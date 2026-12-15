//! End-to-end tests: compile real .c2 programs with the `c2c` binary and run them.

use std::path::PathBuf;
use std::process::{Command, Output};

fn c2c(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_c2c")).args(args).output().expect("failed to run c2c")
}

fn scratch(name: &str, source: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("c2c-tests-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join(name);
    std::fs::write(&path, source).unwrap();
    path
}

fn run_source(name: &str, source: &str) -> Output {
    let path = scratch(name, source);
    c2c(&["run", path.to_str().unwrap()])
}

fn stdout(o: &Output) -> String {
    String::from_utf8_lossy(&o.stdout).into_owned()
}

#[test]
fn hello_example_matches_expected_output() {
    let root = env!("CARGO_MANIFEST_DIR");
    let out = c2c(&["run", &format!("{root}/examples/hello.c2")]);
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    let expected = std::fs::read_to_string(format!("{root}/tests/expected/hello.out")).unwrap();
    assert_eq!(stdout(&out), expected);
}

#[test]
fn small_integer_types_wrap_at_their_width() {
    let out = run_source(
        "wrap.c2",
        "var x: u8 = 250; x += 10; let m: i8 = -128; let y: i8 = 100; let s = y + y;\n\
         print(x, m, s, s < 0 as i8);",
    );
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    assert_eq!(stdout(&out), "4 -128 -56 true\n");
}

#[test]
fn floats_print_shortest_round_trip() {
    let out = run_source(
        "floats.c2",
        "let a = 0.1 + 0.2; let b = 3.0; let c = 7.5 % 2.0; let d: f32 = 1 / 3;\nprint(a, b, c, d);",
    );
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    assert_eq!(stdout(&out), "0.30000000000000004 3.0 1.5 0.33333334\n");
}

#[test]
fn integer_limits_and_casts() {
    let out = run_source(
        "limits.c2",
        "let lo: i64 = -9223372036854775808; let hi: u64 = 18446744073709551615;\n\
         let t = 9.99 as i32; let f = 3 as f64 / 2.0;\nprint(lo, hi, t, f, \"tab\\there\");",
    );
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    assert_eq!(stdout(&out), "-9223372036854775808 18446744073709551615 9 1.5 tab\there\n");
}

#[test]
fn type_errors_are_reported_with_location() {
    let out = run_source("bad.c2", "let x = 10;\nlet y = 2.5;\nlet z = x * y;\n");
    assert_eq!(out.status.code(), Some(1));
    let err = String::from_utf8_lossy(&out.stderr);
    assert!(err.contains("bad.c2:3:13: error: mismatched operand types"), "{err}");
    assert!(err.contains("let z = x * y;"), "{err}");
}

#[test]
fn emit_prints_cpp() {
    let path = scratch("emit.c2", "let x = 1;\nprint(x);");
    let out = c2c(&["emit", path.to_str().unwrap()]);
    let cpp = stdout(&out);
    assert!(cpp.contains("int main()") && cpp.contains("v_x"), "{cpp}");
}

#[test]
fn rejects_non_c2_files() {
    let out = c2c(&["build", "foo.txt"]);
    assert_eq!(out.status.code(), Some(2));
}
