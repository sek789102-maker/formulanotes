use super::{generate, Options};
use crate::source::SourceMap;

fn gen_with(src: &str, opts: Options) -> String {
    let mut sources = SourceMap::default();
    let id = sources.add("t.c2".into(), src.into());
    let module = crate::parser::parse_module(crate::lexer::tokenize(src, id).unwrap()).unwrap();
    let mut program = crate::driver::merge(vec![module]);
    crate::sema::check_program(&mut program).unwrap();
    let cpp = generate(&program, &sources, &opts);
    cpp[cpp.find("// ---- program ----").unwrap()..].to_string()
}

fn gen(src: &str) -> String {
    gen_with(src, Options::default())
}

#[test]
fn line_directives_map_to_source() {
    let cpp = gen_with("let a = 1;\nprint(a);", Options { line_directives: true, ..Default::default() });
    assert!(cpp.contains("#line 2 \"t.c2\""), "{cpp}");
}

#[test]
fn extern_functions_bind_by_symbol() {
    let cpp = gen("extern \"C\" fn puts(s: str) -> i32; let r = puts(\"x\");");
    assert!(cpp.contains("extern \"C\" std::int32_t c2x_puts(const char*) __asm__(C2_SYM(\"puts\"));"), "{cpp}");
    assert!(cpp.contains("c2x_puts((std::string_view(\"x\", 1)).data())"), "{cpp}");
}

#[test]
fn top_level_tensors_are_static_and_indexing_is_flat() {
    let cpp = gen("var t: tensor<f32, [4, 8]>; t[1, 2] = 3.0;");
    assert!(cpp.contains("static c2rt::Fixed<float, 4, 8> v_t{};"), "{cpp}");
    assert!(cpp.contains("v_t.d[(INT64_C(1)) * 8 + (INT64_C(2))] = 3.0f;"), "{cpp}");
}

#[test]
fn debug_mode_checks_indices() {
    let cpp = gen_with("var t: tensor<f32, [4]>; t[2] = 1.0;", Options { debug: true, ..Default::default() });
    assert!(cpp.contains("c2rt::check_index(INT64_C(2), 4, \"t.c2\", 1)"), "{cpp}");
}

#[test]
fn fused_matmul_epilogue_is_one_gemm_call() {
    let cpp = gen("var x: tensor<f32, [4, 8]>; var w: tensor<f32, [8, 2]>; var b: tensor<f32, [2]>; let y = relu(x @ w + b);");
    assert_eq!(cpp.matches("c2rt::gemm<float>").count(), 1, "{cpp}");
    assert!(cpp.contains("c2rt::relu((static_cast<float>(c2_c[c2_j]) +"), "{cpp}");
}

#[test]
fn narrow_integers_wrap_like_cxx_casts() {
    let cpp = gen("let a: i8 = 100; let b = a + a;");
    assert!(cpp.contains("static_cast<std::int8_t>(v_a + v_a)"), "{cpp}");
}

#[test]
fn kernels_for_cpu_and_cuda() {
    let src = "@kernel fn k(x: device<f32>) { x[global_id()] = 1.0; } let d: device<f32> = device_alloc(8); launch k[2, 4](d);";
    let cpu = gen(src);
    assert!(cpu.contains("static void f_k(const c2rt::KCtx& c2_k, float* v_x)"), "{cpu}");
    assert!(cpu.contains("c2rt::launch("), "{cpu}");
    let cuda = gen_with(src, Options { cuda: true, ..Default::default() });
    assert!(cuda.contains("__global__ void f_k(float* v_x)"), "{cuda}");
    assert!(cuda.contains("blockIdx.x"), "{cuda}");
    assert!(cuda.contains("<<<"), "{cuda}");
}
