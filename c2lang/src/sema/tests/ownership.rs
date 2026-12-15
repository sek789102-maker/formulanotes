use super::{fails, passes};

const MK: &str = "fn mk(n: i64) -> tensor<f32, [?]> { let t: tensor<f32, [?]> = zeros(n); return t; } ";

#[test]
fn heap_tensors_move() {
    passes(&format!("{MK} let a = mk(4); let b = a; print(b[0]);"));
    fails(&format!("{MK} let a = mk(4); let b = a; print(a[0]);"), "use of moved value `a`");
    fails(&format!("{MK} fn eat(t: tensor<f32, [?]>) {{}} let a = mk(4); eat(a); eat(a);"), "moved");
    passes(&format!("{MK} fn look(t: &tensor<f32, [?]>) -> f32 {{ return t[0]; }} let a = mk(4); let x = look(a); let y = look(a);"));
}

#[test]
fn moves_in_loops_and_branches() {
    fails(&format!("{MK} let a = mk(4); for i in 0..2 {{ let b = a; }}"), "inside a loop");
    fails(&format!("{MK} let a = mk(4); let c = true; if c {{ let b = a; }} print(a[0]);"), "moved");
    // Tensor assignment writes elements, so a moved-from tensor stays dead...
    fails(&format!("{MK} var a = mk(4); let b = a; a = mk(2);"), "moved");
    // ...while owning structs are re-bound by assignment.
    let w = "struct W { t: tensor<f32, [?]> } ";
    passes(&format!("{MK}{w} var a = W {{ t: mk(4) }}; let b = a; a = W {{ t: mk(2) }}; print(a.t[0]);"));
}

#[test]
fn references_cannot_be_moved_from() {
    fails(&format!("{MK} fn f(t: &tensor<f32, [?]>) {{ let u = t; }}"), "reference parameter");
    fails(&format!("{MK} fn f(t: &tensor<f32, [?]>) {{ t[0] = 1.0; }}"), "immutable");
    passes(&format!("{MK} fn f(t: &mut tensor<f32, [?]>) {{ t[0] = 1.0; }} var a = mk(2); f(a);"));
    fails(&format!("{MK} fn f(t: &mut tensor<f32, [?]>) {{}} f(mk(2));"), "must be a variable");
}

#[test]
fn fields_cannot_be_moved_out() {
    let s = "struct W { t: tensor<f32, [?]> } ";
    fails(&format!("{MK}{s} let w = W {{ t: mk(2) }}; let u = w.t;"), "out of a field");
    passes(&format!("{MK}{s} let w = W {{ t: mk(2) }}; let v = w; print(v.t[0]);"));
}

#[test]
fn views_cannot_outlive_temporaries() {
    fails(&format!("{MK} let v = mk(4)[0..2];"), "slice a temporary");
    passes(&format!("{MK} let a = mk(4); let v = a[1..3]; print(v[0]);"));
}
