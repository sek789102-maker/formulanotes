use super::*;
use crate::ast::ExprKind;
use crate::lexer::Lexer;

fn parse(src: &str) -> Result<Program> {
    Parser::new(Lexer::new(src).tokenize()?).parse_program()
}

#[test]
fn respects_precedence() {
    let prog = parse("let x = 1 + 2 * 3;").unwrap();
    let Stmt::Decl { init: Some(init), .. } = &prog.stmts[0] else { panic!() };
    let ExprKind::Binary(BinOp::Add, _, rhs) = &init.kind else { panic!("{init:?}") };
    assert!(matches!(rhs.kind, ExprKind::Binary(BinOp::Mul, _, _)));
}

#[test]
fn parses_print_and_assign() {
    let prog = parse("var a = 1; a += 2; print(\"a\", a);").unwrap();
    assert_eq!(prog.stmts.len(), 3);
    assert!(matches!(prog.stmts[2], Stmt::Print { ref args, .. } if args.len() == 2));
}

#[test]
fn rejects_missing_semicolon() {
    let err = parse("let x = 1\nprint(x);").unwrap_err();
    assert!(err.message.contains("expected `;`"), "{}", err.message);
}

#[test]
fn rejects_chained_comparison() {
    assert!(parse("let b = 1 < 2 < 3;").is_err());
}

#[test]
fn parses_tensor_types_and_literals() {
    let prog = parse("var a: tensor<f32, [2, 3]>; let b: tensor<i32, [2]>= [1, 2];").unwrap();
    let Stmt::Decl { ty: Some(Type::Tensor(t)), init: None, .. } = &prog.stmts[0] else { panic!() };
    assert_eq!(t.dims(), &[2, 3]);
    assert_eq!(t.elem(), Type::F32);
    let Stmt::Decl { init: Some(init), .. } = &prog.stmts[1] else { panic!() };
    assert!(matches!(&init.kind, ExprKind::ArrayLit(items) if items.len() == 2));
}

#[test]
fn rejects_bad_tensor_types() {
    assert!(parse("var a: tensor<f32, [0]>;").is_err());
    assert!(parse("var a: tensor<bool, [2]>;").is_err());
    assert!(parse("var a: tensor<f32, [n]>;").is_err());
    assert!(parse("var a: i32;").is_err(), "scalars still need an initializer");
}

#[test]
fn parses_loops_with_modes_and_reductions() {
    let src = "var s = 0.0; var t: tensor<f64, [8]>;\n\
               parallel for i in 0..8 reduce(+: s) { t[i] = i as f64; s += t[i]; }\n\
               simd for j in 0..8 { t[j] *= 2.0; }\n\
               for k in 0..2 { print(k); }";
    let prog = parse(src).unwrap();
    let modes: Vec<LoopMode> = prog
        .stmts
        .iter()
        .filter_map(|s| if let Stmt::For(l) = s { Some(l.mode) } else { None })
        .collect();
    assert_eq!(modes, vec![LoopMode::Parallel, LoopMode::Simd, LoopMode::Seq]);
    let Stmt::For(l) = &prog.stmts[2] else { panic!() };
    assert_eq!(l.reduce.len(), 1);
    assert_eq!(l.reduce[0].name, "s");
    assert!(matches!(&l.body[0], Stmt::Assign { target: Place::Index(n, idx), .. } if n == "t" && idx.len() == 1));
}

#[test]
fn contextual_keywords_remain_usable_as_names() {
    assert!(parse("let parallel = 1; let simd = 2; let reduce = 3; let tensor = 4;").is_ok());
}

#[test]
fn reports_unclosed_block() {
    let err = parse("for i in 0..3 { print(i);").unwrap_err();
    assert!(err.message.contains("expected `}`"), "{}", err.message);
}
