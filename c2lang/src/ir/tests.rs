use super::*;
use crate::ast::Stmt;

/// Parses and checks `src`, then plans the initializer of its last declaration.
fn plan_of(src: &str) -> String {
    let tokens = crate::lexer::tokenize(src, 0).unwrap();
    let module = crate::parser::parse_module(tokens).unwrap();
    let mut program = crate::driver::merge(vec![module]);
    crate::sema::check_program(&mut program).unwrap();
    let Some(Stmt::Decl { init: Some(e), .. }) = program.main.last() else { panic!("no decl") };
    let g = lower(e);
    let plan = fuse(&g);
    describe(&g, &plan)
}

const DECLS: &str = "var x: tensor<f32, [4, 8]>; var w: tensor<f32, [8, 16]>; var b: tensor<f32, [16]>; ";

#[test]
fn bias_and_activation_fuse_into_gemm() {
    let p = plan_of(&format!("{DECLS} let y = relu(x @ w + b);"));
    assert_eq!(p.lines().count(), 1, "{p}");
    assert!(p.contains("gemm+epilogue") && p.contains("relu(((in0 @ in1) + in2))"), "{p}");
}

#[test]
fn elementwise_tree_is_one_kernel() {
    let p = plan_of(&format!("{DECLS} let y = exp(b * 2.0) - b / 3.0;"));
    assert_eq!(p.lines().count(), 1, "{p}");
    assert!(p.starts_with("  kernel 0: elementwise"), "{p}");
}

#[test]
fn row_ops_are_boundaries() {
    let p = plan_of(&format!("{DECLS} let y = softmax(x @ w * 0.5) + 1.0;"));
    let kinds: Vec<&str> = p.lines().map(|l| l.split_whitespace().nth(2).unwrap()).collect();
    assert_eq!(kinds, ["gemm+epilogue", "row-op", "elementwise"], "{p}");
}

#[test]
fn two_matmuls_do_not_share_an_epilogue() {
    let p = plan_of(&format!("{DECLS} let y = x @ w + x @ w;"));
    let kinds: Vec<&str> = p.lines().map(|l| l.split_whitespace().nth(2).unwrap()).collect();
    assert_eq!(kinds, ["gemm", "gemm", "elementwise"], "{p}");
}
