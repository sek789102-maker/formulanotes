use super::{fails, passes};

#[test]
fn static_shapes_and_literals() {
    passes("let t: tensor<f32, [2, 2]> = [1, 2, 3, 4]; let x = t[1, 1];");
    fails("let t: tensor<f32, [2, 2]> = [1, 2, 3];", "has 4 elements");
    fails("var t: tensor<f32, [4, 4]>; t[1, 4] = 1.0;", "index 4 is out of bounds for dimension 1");
    fails("var t: tensor<f32, [4]>; let x = t[1, 2];", "rank 1");
    fails("fn f() { var t: tensor<f32, [1024, 1024]>; }", "too large for the stack");
    fails("var t: tensor<bool, [4]>;", "must be numeric");
}

#[test]
fn dynamic_shapes() {
    passes("let n = 8; var a: tensor<f32, [?, 4]> = zeros(n, 4); let b: tensor<f32, [?]> = full(1.5, n);");
    fails("var a: tensor<f32, [?, 4]>;", "dynamic shape");
    fails("let a: tensor<f32, [?, 4]> = zeros(3, 5);", "does not match");
    fails("let a = zeros(3);", "needs a declared tensor type");
}

#[test]
fn algebra_and_broadcasting() {
    let d = "var x: tensor<f32, [4, 8]>; var w: tensor<f32, [8, 3]>; var b: tensor<f32, [3]>; ";
    passes(&format!("{d} let y = relu(x @ w + b); let z = y * 2.0 - 1.0; let s = softmax(z);"));
    passes(&format!("{d} let h = (x as f16) @ (w as f16); let q = sum(x, 1); let t = transpose(x);"));
    fails(&format!("{d} let y = w @ x;"), "matmul shape mismatch");
    fails(&format!("{d} let y = x + b;"), "cannot be broadcast");
    fails(&format!("{d} let y = x + (b as f64);"), "element types differ");
    fails(&format!("{d} let y = x % 2.0;"), "not defined for tensors");
    passes(&format!("{d} let y = x * 2;"));
    passes("var q: tensor<i8, [2, 2]>; let r = q @ q; let s: tensor<i32, [2, 2]> = r;");
    fails("var q: tensor<i32, [2, 2]>; let r = q @ q;", "supported for `i8`");
}

#[test]
fn slices_and_views() {
    let d = "var x: tensor<f32, [4, 8]>; ";
    passes(&format!("{d} let v = x[1..3, :]; let r = x[2, 2..]; x[0, :] = 1.0; x[1..3, 0..2] = v[:, 0..2];"));
    fails(&format!("{d} let v = x[3..2, :];"), "empty slice");
    fails(&format!("{d} let v = x[0..9, :];"), "out of range");
    fails(&format!("{d} let v = x[0..2, :]; vstore(v, 0, splat(1.0));"), "");
}

#[test]
fn nn_builtins() {
    let d = "var x: tensor<f32, [4, 8]>; var g: tensor<f32, [8]>; ";
    passes(&format!("{d} let y = layernorm(x, g, g); let z = layernorm(x, g, g, 1e-6); let s = sum(x);"));
    fails(&format!("{d} var bad: tensor<f32, [4]>; let y = layernorm(x, bad, g);"), "gamma/beta");
    fails(&format!("{d} let y = shape(x, 2);"), "constant axis");
    fails("var q: tensor<i32, [4]>; let s = softmax(q);", "float tensor");
    passes(&format!("{d} let ok = save(\"w.bin\", x); let ok2 = load(\"w.bin\", x);"));
}
