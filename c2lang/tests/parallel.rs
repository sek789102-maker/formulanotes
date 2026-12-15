//! End-to-end tests for tensors, `parallel for`, `simd for` and reductions.
//! Every program is run under both parallel backends (the built-in thread pool and
//! OpenMP) and with several thread counts; the output must be identical.

mod common;
use common::*;

/// Deterministic program exercising tensors, loop modes, reductions and edge cases.
const PROGRAM: &str = r#"
let w: tensor<i32, [2, 3]> = [1, 2, 3, 4, 5, 6];
var t: tensor<i64, [3, 4, 5]>;
parallel for i in 0..3 {
    for j in 0..4 {
        simd for k in 0..5 {
            t[i, j, k] = i * 100 + j * 10 + k;
        }
    }
}
print(t[0, 0, 0], t[1, 2, 3], t[2, 3, 4]);
print(w[0, 2], w[1, 0]);

var total = 0;
var prod = 1.0;
var count: i32 = 0;
parallel for i in 1..21 reduce(+: total, *: prod, +: count) {
    total += i;
    prod *= 1.5;
    count += 1;
}
print(total, prod, count);

var odd = 0;
parallel for i in 0..1001 reduce(+: odd) { odd += i; }
print(odd);

parallel for i in 5..5 { print("never"); }
parallel for i in 10..3 { print("never"); }

var out: tensor<f64, [8]>;
parallel for i in 0..8 {
    var tmp: tensor<f64, [4]>;
    for j in 0..4 { tmp[j] = (i * j) as f64; }
    var s = 0.0;
    for j in 0..4 { s += tmp[j]; }
    out[i] = s;
}
var o = 0.0;
simd for i in 0..8 reduce(+: o) { o += out[i]; }
print(o);

var c8: u8 = 0;
parallel for i in 0..300 reduce(+: c8) { c8 += 1; }
print(c8);

let a: tensor<f32, [2, 3]> = [1, 2, 3, 4, 5, 6];
let b: tensor<f32, [3, 2]> = [7, 8, 9, 10, 11, 12];
var c: tensor<f32, [2, 2]>;
parallel for i in 0..2 {
    for k in 0..3 {
        simd for j in 0..2 { c[i, j] += a[i, k] * b[k, j]; }
    }
}
print(c[0, 0], c[0, 1], c[1, 0], c[1, 1]);
"#;

const EXPECTED: &str = "0 123 234\n3 4\n210 3325.256730079651 20\n500500\n168.0\n44\n58.0 64.0 139.0 154.0\n";

fn run_program(extra: &[&str], threads: Option<&str>) -> String {
    let path = scratch("parallel_semantics.c2", PROGRAM);
    let mut args = vec!["run"];
    args.extend_from_slice(extra);
    args.push(path.to_str().unwrap());
    let env: Vec<(&str, &str)> = threads.map(|t| vec![("OMP_NUM_THREADS", t)]).unwrap_or_default();
    ok(&c2c_env(&args, &env))
}

#[test]
fn parallel_semantics_default_backend() {
    assert_eq!(run_program(&[], None), EXPECTED);
}

#[test]
fn parallel_semantics_thread_pool_any_thread_count() {
    for threads in [Some("1"), Some("3"), Some("7")] {
        assert_eq!(run_program(&[], threads), EXPECTED, "threads = {threads:?}");
    }
}

#[test]
fn parallel_semantics_openmp_when_available() {
    // g++ ships libgomp almost everywhere; skip silently where it is missing.
    let probe = std::process::Command::new("g++").arg("--version").output();
    if !probe.map(|o| o.status.success()).unwrap_or(false) {
        return;
    }
    for threads in [None, Some("1"), Some("3")] {
        assert_eq!(run_program(&["--openmp", "--cxx", "g++"], threads), EXPECTED, "threads = {threads:?}");
    }
}

#[test]
fn build_reports_parallel_backend() {
    let path = scratch("backend.c2", "var s = 0; parallel for i in 0..4 reduce(+: s) { s += i; } print(s);");
    let exe = path.with_extension("bin");
    let out = ok(&c2c(&["build", path.to_str().unwrap(), "-o", exe.to_str().unwrap()]));
    assert!(out.contains("parallel backend: thread pool"), "{out}");
    let run = std::process::Command::new(&exe).output().unwrap();
    assert_eq!(stdout(&run), "6\n");
}

fn check_bench(extra: &[&str]) {
    let mut args = vec!["run"];
    args.extend_from_slice(extra);
    let bench = example("ai_bench.c2");
    args.push(&bench);
    let out = ok(&c2c(&args));
    // Checksums verified independently (closed-form sums in Python).
    for line in [
        "matmul checksum: 201325824.0 | match: true",
        "dot result: -17.0 | match: true",
        "relu checksum: 19473539.0",
        "built-in @",
        "=== done ===",
    ] {
        assert!(out.contains(line), "missing `{line}` in:\n{out}");
    }
    assert!(out.contains("GFLOP/s") && out.contains("GB/s"), "{out}");
}

#[test]
fn ai_bench_runs_and_verifies_default_backend() {
    check_bench(&[]);
}

#[test]
fn ai_bench_runs_and_verifies_openmp() {
    check_bench(&["--openmp", "--cxx", "g++"]);
}

#[test]
fn data_races_are_compile_errors() {
    let out = run_source("race.c2", "var s = 0;\nparallel for i in 0..8 {\n    s += i;\n}\n");
    assert_eq!(out.status.code(), Some(1));
    let err = stderr(&out);
    assert!(err.contains("race.c2:3:5: error: data race: `s`"), "{err}");
    assert!(err.contains("reduce(+: s)"), "{err}");
}

#[test]
fn out_of_bounds_constant_index_is_a_compile_error() {
    let out = run_source("oob.c2", "var t: tensor<f32, [4, 4]>;\nt[1, 4] = 1.0;\n");
    assert_eq!(out.status.code(), Some(1));
    assert!(stderr(&out).contains("index 4 is out of bounds for dimension 1"), "{}", stderr(&out));
}
