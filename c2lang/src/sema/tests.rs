use super::*;
use crate::{lexer::Lexer, parser::Parser};

fn check(src: &str) -> Result<Program> {
    let mut prog = Parser::new(Lexer::new(src).tokenize()?).parse_program()?;
    check_program(&mut prog)?;
    Ok(prog)
}

fn err(src: &str) -> String {
    check(src).expect_err("expected a compile error").message
}

#[test]
fn literals_adapt_to_context() {
    let prog = check("let a: f32 = 1 + 2.5; let b: u8 = 255; let c: i8 = -128;").unwrap();
    let Stmt::Decl { ty, .. } = &prog.stmts[0] else { panic!() };
    assert_eq!(*ty, Some(Type::F32));
}

#[test]
fn rejects_implicit_conversion() {
    assert!(err("let a = 1; let b = 2.0; let c = a + b;").contains("mismatched"));
    assert!(check("let a = 1; let b = 2.0; let c = a as f64 + b;").is_ok());
}

#[test]
fn rejects_overflowing_literal() {
    assert!(check("let b: u8 = 256;").is_err());
    assert!(check("let b: i8 = -129;").is_err());
}

#[test]
fn enforces_mutability() {
    assert!(check("let a = 1; a = 2;").is_err());
    assert!(check("var a = 1; a += 2;").is_ok());
    assert!(err("let t: tensor<f32, [2]>; t[0] = 1.0;").contains("immutable"));
}

#[test]
fn rejects_undeclared_and_redeclared() {
    assert!(check("print(x);").is_err());
    assert!(check("let x = 1; let x = 2;").is_err());
    assert!(err("let i = 1; for i in 0..3 { }").contains("already declared"));
}

#[test]
fn tensor_indexing_is_typed_and_bounds_checked() {
    assert!(check("var t: tensor<f32, [2, 3]>; t[1, 2] = 4; let x: f32 = t[0, 0] * 2.0;").is_ok());
    assert!(err("var t: tensor<f32, [2, 3]>; t[2, 0] = 1.0;").contains("out of bounds"));
    assert!(err("var t: tensor<f32, [2, 3]>; t[-1, 0] = 1.0;").contains("out of bounds"));
    assert!(err("var t: tensor<f32, [2, 3]>; t[0] = 1.0;").contains("rank 2"));
    assert!(err("var t: tensor<f32, [4]>; t[1.5] = 1.0;").contains("integer"));
    assert!(err("var t: tensor<f32, [4]>; let x: f64 = t[0];").contains("type mismatch"));
}

#[test]
fn tensors_must_be_used_elementwise() {
    assert!(err("var t: tensor<f32, [4]>; print(t);").contains("must be indexed"));
    assert!(err("var a: tensor<f32, [4]>; var b: tensor<f32, [4]>; a = b;").contains("whole tensor"));
    assert!(err("let x = 3; print(x[0]);").contains("cannot be indexed"));
}

#[test]
fn tensor_literals_must_match_shape() {
    assert!(check("let v: tensor<i32, [2, 2]> = [1, 2, 3, 4];").is_ok());
    assert!(err("let v: tensor<i32, [2, 2]> = [1, 2, 3];").contains("4 elements"));
    assert!(err("let v = [1, 2];").contains("needs a tensor type"));
    assert!(err("let v: tensor<i32, [2]> = [1, 2.5];").contains("type mismatch"));
}

#[test]
fn big_tensors_must_be_top_level() {
    assert!(check("var big: tensor<f32, [1024, 1024]>;").is_ok());
    let e = err("for i in 0..2 { var big: tensor<f32, [1024, 1024]>; }");
    assert!(e.contains("top level"), "{e}");
}

#[test]
fn loop_variables_are_scoped_and_immutable() {
    assert!(check("for i in 0..3 { print(i); } for i in 0..3 { print(i); }").is_ok());
    assert!(err("for i in 0..3 { i = 2; }").contains("immutable"));
    assert!(err("for i in 0..3 { } print(i);").contains("undeclared"));
    assert!(err("for i in 0.0..3.0 { }").contains("integers"));
    let prog = check("let n: i32 = 4; for i in 0..n { }").unwrap();
    let Stmt::For(l) = &prog.stmts[1] else { panic!() };
    assert_eq!(l.var_ty, Some(Type::I32));
}

#[test]
fn parallel_loops_reject_data_races() {
    let e = err("var s = 0.0; parallel for i in 0..8 { s += 1.0; }");
    assert!(e.contains("data race") && e.contains("reduce(+: s)"), "{e}");
    assert!(check("var s = 0.0; parallel for i in 0..8 reduce(+: s) { s += 1.0; }").is_ok());
    assert!(err("var s = 0.0; simd for i in 0..8 { s += 1.0; }").contains("data race"));
    // Locals declared inside the loop body are private to each iteration.
    assert!(check("parallel for i in 0..8 { var x = 1; x += 2; }").is_ok());
    // Tensor element writes are allowed.
    assert!(check("var t: tensor<i64, [8]>; parallel for i in 0..8 { t[i] = i * 2; }").is_ok());
    // A sequential loop nested in a parallel loop is still inside the parallel region.
    assert!(err("var s = 0; parallel for i in 0..8 { for j in 0..2 { s += 1; } }").contains("data race"));
}

#[test]
fn reductions_are_validated() {
    assert!(err("let s = 0; parallel for i in 0..8 reduce(+: s) { }").contains("numeric `var`"));
    assert!(err("parallel for i in 0..8 reduce(+: nope) { }").contains("undeclared"));
    assert!(err("var s = 0; for i in 0..8 reduce(+: s) { }").contains("only allowed"));
    // Inner simd reduction of a variable shared by the outer parallel loop is a race.
    let src = "var s = 0.0; parallel for i in 0..4 { simd for j in 0..4 reduce(+: s) { s += 1.0; } }";
    assert!(err(src).contains("data race"));
    let ok = "var s = 0.0; parallel for i in 0..4 reduce(+: s) { simd for j in 0..4 reduce(+: s) { s += 1.0; } }";
    assert!(check(ok).is_ok());
}

#[test]
fn loop_nesting_rules() {
    assert!(check("parallel for i in 0..4 { simd for j in 0..4 { } }").is_ok());
    assert!(err("parallel for i in 0..4 { parallel for j in 0..4 { } }").contains("cannot be nested"));
    assert!(err("simd for i in 0..4 { simd for j in 0..4 { } }").contains("cannot be nested"));
    assert!(err("simd for i in 0..4 { parallel for j in 0..4 { } }").contains("cannot be nested"));
}

#[test]
fn builtins_are_typed() {
    assert!(check("let t = now(); let n = threads(); let r = sqrt(2.0); let m = max(1, 2);").is_ok());
    assert!(check("let x: f32 = 2.0; let y: f32 = sqrt(x) + tanh(x);").is_ok());
    assert!(err("let i = 2; let r = sqrt(i);").contains("expects a float"));
    assert!(err("let r = foo(2);").contains("unknown function"));
    assert!(err("let r = now(1);").contains("expects 0"));
    assert!(err("let now = 1;").contains("reserved"));
}
