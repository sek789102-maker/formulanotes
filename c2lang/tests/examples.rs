//! Runs every example program and compares its output with `tests/expected/*.out`
//! (with the default compiler and with g++, and under `--debug`).

mod common;
use common::*;

fn expected(name: &str) -> String {
    let path = format!("{}/tests/expected/{name}.out", env!("CARGO_MANIFEST_DIR"));
    std::fs::read_to_string(path).unwrap()
}

fn check(name: &str, extra: &[&str]) {
    let file = example(&format!("{name}.c2"));
    let mut args = vec!["run"];
    args.extend_from_slice(extra);
    args.push(&file);
    assert_eq!(ok(&c2c(&args)), expected(name), "{name} with {extra:?}");
}

#[test]
fn hello() {
    check("hello", &[]);
}

#[test]
fn lang_tour_core_language() {
    check("lang_tour", &[]);
    check("lang_tour", &["--cxx", "g++"]);
}

#[test]
fn tensor_ops_engine() {
    check("tensor_ops", &[]);
    check("tensor_ops", &["--cxx", "g++"]);
    check("tensor_ops", &["--debug"]);
}

#[test]
fn gpu_saxpy_emulated() {
    check("gpu_saxpy", &[]);
    check("gpu_saxpy", &["--debug"]);
}

#[test]
fn transformer_block_drives_hardware() {
    let out = ok(&c2c(&["run", &example("transformer_hw_control.c2")]));
    for line in [
        "verify fused q[5,7]: true",
        "layernorm row 0 sums to ~0: true",
        "registers: CTRL 33 | STATUS 2 |",
        "=== done ===",
    ] {
        assert!(out.contains(line), "missing `{line}` in:\n{out}");
    }
    assert!(out.contains("us per block") && out.contains("GFLOP/s"), "{out}");
}

#[test]
fn fusion_plan_is_printed() {
    let out = ok(&c2c(&["emit", "--ir", &example("tensor_ops.c2")]));
    assert!(out.contains("gemm+epilogue") && out.contains("relu(((in0 @ in1) + in2))"), "{out}");
}

/// The CUDA output is syntax-checked with clang's CUDA mode (no SDK needed), host and
/// device side. Skipped when clang++ is not installed.
#[test]
fn cuda_emission_is_valid_cuda() {
    if std::process::Command::new("clang++").arg("--version").output().is_err() {
        return;
    }
    let cu = ok(&c2c(&["emit", "--target", "cuda", &example("gpu_saxpy.c2")]));
    assert!(cu.contains("__global__ void f_saxpy(") && cu.contains("<<<"), "{cu}");
    let path = scratch("saxpy.cu", &cu);
    for side in ["--cuda-host-only", "--cuda-device-only"] {
        let out = std::process::Command::new("clang++")
            .args(["-x", "cuda", "--cuda-gpu-arch=sm_70", "-nocudainc", "-nocudalib", side, "-fsyntax-only"])
            .args(["-std=c++20", "-include", "__clang_cuda_builtin_vars.h"])
            .args(["-D__global__=__attribute__((global))", "-D__host__=__attribute__((host))"])
            .arg("-D__device__=__attribute__((device))")
            .arg(&path)
            .output()
            .unwrap();
        assert!(out.status.success(), "{side}: {}", stderr(&out));
    }
}
