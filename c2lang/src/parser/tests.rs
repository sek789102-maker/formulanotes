use super::*;
use crate::ast::{BinOp, ExprKind, IndexArg, LoopMode, Stmt, TypeExpr, UnOp};
use crate::lexer::tokenize;

fn parse(src: &str) -> Result<Module> {
    parse_module(tokenize(src, 0)?)
}

fn first_init(src: &str) -> crate::ast::Expr {
    let m = parse(src).unwrap();
    let Stmt::Decl { init: Some(e), .. } = &m.stmts[0] else { panic!("{:?}", m.stmts[0]) };
    e.clone()
}

#[test]
fn respects_precedence() {
    let e = first_init("let x = 1 + 2 * 3;");
    let ExprKind::Binary(BinOp::Add, _, rhs) = &e.kind else { panic!("{e:?}") };
    assert!(matches!(rhs.kind, ExprKind::Binary(BinOp::Mul, _, _)));
    // Bitwise binds tighter than comparison (unlike C).
    let e = first_init("let b = x & 4 == 0;");
    assert!(matches!(e.kind, ExprKind::Binary(BinOp::Eq, _, _)), "{e:?}");
    // `@` sits with `*`.
    let e = first_init("let y = a @ b + c;");
    assert!(matches!(e.kind, ExprKind::Binary(BinOp::Add, _, _)), "{e:?}");
}

#[test]
fn parses_items() {
    let src = r#"
        import "lib.c2";
        const N = 64;
        struct Layer { w: tensor<f32, [N, ?]>, scale: f32, }
        extern "C" fn abs(x: i32) -> i32;
        inline fn add(a: i32, b: &mut f32) -> i32 { return a; }
        @kernel fn k(x: device<f32>) { }
        print(add(1, 2));
    "#;
    let m = parse(src).unwrap();
    assert_eq!(m.imports[0].0, "lib.c2");
    assert_eq!(m.consts[0].name, "N");
    assert_eq!(m.structs[0].fields.len(), 2);
    assert_eq!(m.externs[0].name, "abs");
    assert!(m.fns[0].inline && !m.fns[0].kernel);
    assert!(m.fns[1].kernel);
    assert!(matches!(m.fns[0].params[1].ty, TypeExpr::Ref { mutable: true, .. }));
    assert_eq!(m.stmts.len(), 1);
}

#[test]
fn parses_control_flow() {
    let src = "var i = 0; while i < 10 { if i == 3 { i += 2; continue; } else if i > 7 { break; } else { i += 1; } }";
    let m = parse(src).unwrap();
    let Stmt::While { body, .. } = &m.stmts[1] else { panic!() };
    let Stmt::If { els: Some(els), .. } = &body[0] else { panic!() };
    assert!(matches!(els[0], Stmt::If { .. }));
}

#[test]
fn struct_literals_vs_blocks() {
    let m = parse("let p = Point { x: 1.0, y: 2.0 }; if ok { p.x = 3.0; }").unwrap();
    let Stmt::Decl { init: Some(e), .. } = &m.stmts[0] else { panic!() };
    assert!(matches!(&e.kind, ExprKind::StructLit(n, f) if n == "Point" && f.len() == 2));
    assert!(matches!(m.stmts[1], Stmt::If { .. }));
}

#[test]
fn parses_pointers_and_types() {
    let src = "let r: *volatile u32 = 0x4000 as *volatile u32; *r = 1; r[2] |= 1 << 3; let a: atomic<i64>; let v: vec<f32, 8>;";
    let m = parse(src).unwrap();
    assert!(matches!(&m.stmts[0], Stmt::Decl { ty: Some(TypeExpr::Ptr { volatile: true, .. }), .. }));
    let Stmt::Assign { target, .. } = &m.stmts[1] else { panic!() };
    assert!(matches!(target.kind, ExprKind::Unary(UnOp::Deref, _)));
    assert!(matches!(&m.stmts[2], Stmt::Assign { op: Some(BinOp::BitOr), .. }));
}

#[test]
fn nested_generics_split_shift_tokens() {
    assert!(parse("let p: *atomic<vec<f32, 4>> = q;").is_ok());
    assert!(parse("let t: tensor<f32, [2]>= [1.0, 2.0];").is_ok());
}

#[test]
fn parses_slices() {
    let e = first_init("let v = x[0..k, :, 3, ..2, 1..];");
    let ExprKind::Index(_, args) = &e.kind else { panic!() };
    assert!(matches!(args[0], IndexArg::Range(Some(_), Some(_))));
    assert!(matches!(args[1], IndexArg::Full));
    assert!(matches!(args[2], IndexArg::At(_)));
    assert!(matches!(args[3], IndexArg::Range(None, Some(_))));
    assert!(matches!(args[4], IndexArg::Range(Some(_), None)));
}

#[test]
fn parses_loops_and_launch() {
    let src = "parallel for i in 0..n reduce(+: s, *: p) { simd for j in 0..m { } } launch k[4, 256](a, b);";
    let m = parse(src).unwrap();
    let Stmt::For(l) = &m.stmts[0] else { panic!() };
    assert_eq!((l.mode, l.reduce.len()), (LoopMode::Parallel, 2));
    assert!(matches!(&m.stmts[1], Stmt::Launch { kernel, args, .. } if kernel == "k" && args.len() == 2));
}

#[test]
fn reports_errors() {
    assert!(parse("let x = 1\nprint(x);").unwrap_err().message.contains("expected `;`"));
    assert!(parse("let b = 1 < 2 < 3;").is_err());
    assert!(parse("for i in 0..3 { print(i);").unwrap_err().message.contains("expected `}`"));
    assert!(parse("@fast fn f() {}").unwrap_err().message.contains("unknown attribute"));
    assert!(parse("extern \"Rust\" fn f();").is_err());
    assert!(parse("fn f() { fn g() {} }").unwrap_err().message.contains("top level"));
}

#[test]
fn contextual_keywords_remain_names() {
    assert!(parse("let parallel = 1; let simd = 2; let reduce = 3; let tensor = 4; let launch = 5;").is_ok());
}
