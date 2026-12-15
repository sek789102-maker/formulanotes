use super::expr::c_string;
use super::*;
use crate::{lexer::Lexer, parser::Parser, sema};

fn gen(src: &str) -> String {
    let mut prog = Parser::new(Lexer::new(src).tokenize().unwrap()).parse_program().unwrap();
    sema::check_program(&mut prog).unwrap();
    generate(&prog, "test.c2")
}

#[test]
fn emits_const_for_let_and_mutable_for_var() {
    let cpp = gen("let a = 1; var b: f64 = 2.5;");
    assert!(cpp.contains("const std::int64_t v_a = INT64_C(1);"), "{cpp}");
    assert!(cpp.contains("double v_b = 2.5;"), "{cpp}");
}

#[test]
fn merges_constant_print_text() {
    let cpp = gen("let x = 7; print(\"x =\", x, \"!\");");
    assert!(cpp.contains("c2rt::write(\"x = \", 4);"), "{cpp}");
    assert!(cpp.contains("c2rt::write(\" !\\n\", 3);"), "{cpp}");
}

#[test]
fn escapes_strings() {
    assert_eq!(c_string("a\"b\n"), "\"a\\\"b\\n\"");
    assert_eq!(c_string("é"), "\"\\303\\251\"");
}

#[test]
fn top_level_tensors_are_static_and_contiguous() {
    let cpp = gen("var a: tensor<f32, [512, 256]>; let b: tensor<i32, [2]> = [3, 4];");
    assert!(cpp.contains("static c2rt::Tensor<float, 131072> v_a{{}};"), "{cpp}");
    assert!(cpp.contains("static const c2rt::Tensor<std::int32_t, 2> v_b{{3, 4}};"), "{cpp}");
}

#[test]
fn block_local_tensors_live_on_the_stack() {
    let cpp = gen("for i in 0..2 { var t: tensor<f64, [4]>; t[i] = 1.0; }");
    assert!(cpp.contains("[[maybe_unused]] c2rt::Tensor<double, 4> v_t{{}};"), "{cpp}");
    assert!(!cpp.contains("static c2rt::Tensor<double, 4>"), "{cpp}");
}

#[test]
fn indexing_uses_row_major_strides() {
    let cpp = gen("var t: tensor<f32, [2, 3, 4]>; let i = 1; t[i, 2, 3] = 1.0;");
    let want = "v_t.data[static_cast<std::size_t>(v_i) * 12u + 2u * 4u + 3u] = 1.0f;";
    assert!(cpp.contains(want), "{cpp}");
}

#[test]
fn simd_loop_emits_pragma_with_reduction() {
    let cpp = gen("var s = 0.0; simd for i in 0..8 reduce(+: s) { s += 1.0; }");
    assert!(cpp.contains("#pragma omp simd reduction(+:v_s)"), "{cpp}");
    assert!(cpp.contains("for (std::int64_t v_i = c2_lo1; v_i < c2_hi2; ++v_i) {"), "{cpp}");
}

#[test]
fn parallel_loop_emits_openmp_and_thread_fallback() {
    let cpp = gen("var s = 0; parallel for i in 0..100 reduce(+: s) { s += i; }");
    assert!(cpp.contains("#if defined(_OPENMP)"), "{cpp}");
    assert!(cpp.contains("#pragma omp parallel for schedule(static) reduction(+:v_s)"), "{cpp}");
    assert!(cpp.contains("c2rt::parallel_chunks("), "{cpp}");
    assert!(cpp.contains("c2rt::Partials<decltype(v_s)>"), "{cpp}");
    assert!(cpp.contains("#endif"), "{cpp}");
}

#[test]
fn builtins_lower_to_std_math() {
    let cpp = gen("let a: f32 = 2.0; let b = sqrt(a); let c = max(1, 2); let t = now();");
    assert!(cpp.contains("std::sqrt(v_a)"), "{cpp}");
    assert!(cpp.contains("std::max<std::int64_t>(INT64_C(1), INT64_C(2))"), "{cpp}");
    assert!(cpp.contains("c2rt::now()"), "{cpp}");
}
