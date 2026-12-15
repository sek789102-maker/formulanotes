//! End-to-end tests of the core language: imports, FFI, runtime checks, diagnostics.

mod common;
use common::*;

#[test]
fn imports_are_resolved_relative_to_the_importer() {
    scratch("lib/m.c2", "import \"util.c2\";\nfn twice(x: i64) -> i64 { return add(x, x); }");
    scratch("lib/util.c2", "fn add(a: i64, b: i64) -> i64 { return a + b; }");
    let out = run_source("imp_main.c2", "import \"lib/m.c2\";\nimport \"lib/util.c2\";\nprint(twice(21), add(1, 2));");
    assert_eq!(ok(&out), "42 3\n");
}

#[test]
fn imported_files_cannot_contain_statements() {
    scratch("stmts.c2", "fn f() {}\nprint(1);");
    let out = run_source("imp_bad.c2", "import \"stmts.c2\";\nf();");
    let err = stderr(&out);
    assert!(err.contains("stmts.c2:2:1: error: imported files may only contain declarations"), "{err}");
}

#[test]
fn missing_import_is_reported_at_the_import() {
    let out = run_source("imp_missing.c2", "\nimport \"nope.c2\";");
    let err = stderr(&out);
    assert!(err.contains("imp_missing.c2:2:1: error: cannot read") && err.contains("nope.c2"), "{err}");
}

#[test]
fn extern_c_links_against_libm() {
    let src = "extern \"C\" fn hypot(x: f64, y: f64) -> f64;\nprint(hypot(3.0, 4.0));";
    let path = scratch("ffi.c2", src);
    let out = ok(&c2c(&["run", "-l", "m", path.to_str().unwrap()]));
    assert_eq!(out, "5.0\n");
}

#[test]
fn debug_mode_reports_out_of_bounds_with_source_line() {
    let src = "var t: tensor<f32, [4]>;\nvar i = 2;\ni = i * 2;\nt[i] = 1.0;\nprint(\"unreachable\");";
    let path = scratch("oob_rt.c2", src);
    let out = c2c(&["run", "--debug", path.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(101));
    let err = stderr(&out);
    assert!(err.contains("oob_rt.c2:4: runtime error: index 4 is out of bounds for size 4"), "{err}");
}

#[test]
fn dynamic_shape_mismatch_is_a_runtime_error() {
    let src = "let n = 3;\nlet a: tensor<f32, [?]> = zeros(n);\nlet b: tensor<f32, [?]> = zeros(4);\nlet c = a + b;\nprint(c[0]);";
    let out = run_source("shape_rt.c2", src);
    assert_eq!(out.status.code(), Some(101));
    assert!(stderr(&out).contains("shape_rt.c2:4: runtime error: shapes cannot be broadcast together"), "{}", stderr(&out));
}

#[test]
fn ownership_errors_point_at_the_use() {
    let src = "fn mk() -> tensor<f32, [?]> { let t: tensor<f32, [?]> = zeros(2); return t; }\n\
               let a = mk();\nlet b = a;\nprint(a[0]);";
    let out = run_source("moved.c2", src);
    assert_eq!(out.status.code(), Some(1));
    assert!(stderr(&out).contains("moved.c2:4:7: error: use of moved value `a`"), "{}", stderr(&out));
}

#[test]
fn generated_code_has_line_directives() {
    let path = scratch("lines.c2", "let a = 1;\n\nprint(a);");
    let cpp = ok(&c2c(&["emit", path.to_str().unwrap()]));
    assert!(cpp.contains("#line 3 ") && cpp.contains("lines.c2\""), "line directives missing");
    let plain = ok(&c2c(&["emit", "--no-line", path.to_str().unwrap()]));
    assert!(!plain.contains("#line"));
}

#[test]
fn half_precision_arithmetic() {
    let src = "let a: f16 = 1.5;\nlet b: bf16 = 0.5;\nlet c = a * a + 1.0;\nlet d = b * b;\nprint(c, d, (c as f32) + (d as f32));";
    assert_eq!(ok(&run_source("half.c2", src)), "3.25 0.25 3.5\n");
}

#[test]
fn heap_tensors_are_freed_and_reused_in_loops() {
    // 2000 iterations x 4 MB would exhaust memory if temporaries leaked.
    let src = "let n = 1048576;\nvar total = 0.0;\nfor i in 0..2000 {\n    let t: tensor<f32, [?]> = full(1.0, n);\n    \
               let u = t * 2.0;\n    total += sum(u) as f64;\n}\nprint(total);";
    assert_eq!(ok(&run_source("leak.c2", src)), "4194304000.0\n");
}
