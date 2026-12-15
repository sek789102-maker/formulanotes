use super::{fails, passes};

#[test]
fn functions_and_returns() {
    passes("fn f(a: i64, b: i64) -> i64 { if a > b { return a; } else { return b; } } let x = f(1, 2);");
    passes("inline fn sq(x: f32) -> f32 { return x * x; } let y = sq(2.0);");
    fails("fn f(a: i64) -> i64 { if a > 0 { return 1; } }", "may end without returning");
    fails("fn f() -> i64 { return 1; } let x: f64 = f();", "expected `f64`");
    fails("fn f(a: i64) {} f(1, 2);", "expects 1 argument");
    fails("fn f() {} let x = f();", "returns nothing");
    fails("return 3;", "cannot return a value");
}

#[test]
fn control_flow() {
    passes("var i = 0; while i < 10 { i += 1; if i == 5 { break; } else { continue; } }");
    fails("break;", "outside of a loop");
    fails("if 1 { }", "expected `bool`");
    fails("var s = 0; parallel for i in 0..4 reduce(+: s) { if i > 2 { break; } s += i; }", "cannot `break`");
}

#[test]
fn types_and_casts() {
    passes("let a: i32 = 5; let b = a as f64 + 1.5; let c: f16 = 2.5; let d: bf16 = 1.0; let e = c as f32;");
    fails("let a: i32 = 5; let b: i64 = 6; let c = a + b;", "mismatched operand types");
    fails("let a: i8 = 300;", "does not fit in `i8`");
    passes("let a = 7.5; let b = a % 2.0;");
    fails("let h: f16 = 1.0; let r = h % h;", "");
    fails("let x;", "needs a type or an initializer");
    fails("let x: i64;", "must be initialized");
    fails("let x = 1; x = 2;", "immutable");
    fails("let f16 = 3;", "reserved");
    passes("let sum = 3; let now = 4; print(sum + now);");
}

#[test]
fn structs_and_consts() {
    passes("struct P { x: f32, y: f32 } var p = P { x: 1.0, y: 2.0 }; p.x += p.y;");
    passes("const N = 8; const H: f32 = 0.5; var t: tensor<f32, [N, N]>; t[0, 0] = H;");
    fails("struct P { x: f32 } let p = P { x: 1.0 }; let q = p.z;", "no field `z`");
    fails("struct A { b: B } struct B { a: A }", "");
    fails("const N = 2; N = 3;", "cannot assign to constant");
    fails("const N = 0; var t: tensor<f32, [N]>;", "must be a positive integer");
}

#[test]
fn pointers_volatile_atomics_ffi() {
    passes("var x: u32 = 1; let p = &x; *p = 5; let r = 0x4000 as *volatile u32; let q = p + 1;");
    passes("let regs = mmio_sim(8); regs[2] = 7; let v = regs[2] + 1;");
    passes("var a: atomic<i64> = 0; parallel for i in 0..8 { atomic_add(a, i); } let v = atomic_load(a);");
    passes("var a: atomic<f32>; atomic_store(a, 1.5); let ok = atomic_cas(a, 1.5, 2.0);");
    fails("var a: atomic<i64> = 0; a = 3;", "atomic_store");
    fails("var a: atomic<i64> = 0; let b = a;", "cannot be copied");
    fails("var a: atomic<bool>;", "not supported");
    passes("extern \"C\" fn puts(s: str) -> i32; let r = puts(\"hi\");");
    fails("extern \"C\" fn f(t: tensor<f32, [2]>);", "");
}

#[test]
fn races_are_rejected() {
    fails("var s = 0; parallel for i in 0..8 { s += i; }", "data race: `s`");
    fails("var s = 0; simd for i in 0..8 { s = i; }", "data race");
    passes("var s = 0; parallel for i in 0..8 reduce(+: s) { s += i; }");
    passes("var t: tensor<i64, [8]>; parallel for i in 0..8 { t[i] = i; var local = i; local += 1; }");
    fails("parallel for i in 0..2 { parallel for j in 0..2 { } }", "cannot be nested");
}

#[test]
fn vectors() {
    passes("var t: tensor<f32, [16]>; let v: vec<f32, 8> = vload(t, 0); let w = v * v + splat(1.0); vstore(t, 8, w); let s = hsum(w);");
    fails("let v: vec<f32, 3> = splat(1.0);", "not a supported SIMD type");
    fails("let v: vec<f16, 8> = splat(1.0);", "not a supported SIMD type");
}

#[test]
fn kernels() {
    let k = "@kernel fn k(x: device<f32>, n: i64) { let i = global_id(); if i < n { x[i] = x[i] * 2.0; } }";
    passes(&format!("{k} let d: device<f32> = device_alloc(4); launch k[1, 4](d, 4);"));
    fails(&format!("{k} let d: device<f32> = device_alloc(4); k(d, 4);"), "is a kernel");
    fails("let i = global_id();", "only available inside");
    fails("@kernel fn k(x: device<f32>) { print(1); }", "not available inside GPU kernels");
    fails("let d: device<f32> = device_alloc(4); let v = d[0];", "can only be indexed inside");
    fails("@gpu fn k() {}", "unknown attribute");
}
