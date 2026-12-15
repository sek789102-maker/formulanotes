//! Compilation pipeline and host C++ compiler invocation.

use crate::{codegen, lexer::Lexer, parser::Parser, sema};
use std::path::{Path, PathBuf};
use std::process::Command;

/// Options controlling the native build step.
#[derive(Debug, Clone, Default)]
pub struct BuildOptions {
    /// Explicit C++ compiler; falls back to `$CXX`, then `clang++`, then `g++`.
    pub cxx: Option<String>,
    /// Omit `-march=native` so the binary runs on any CPU of the same architecture.
    pub portable: bool,
    /// Keep the generated `.cpp` next to the output binary.
    pub keep_cpp: bool,
}

/// Runs the front end and code generator. On failure returns a rendered diagnostic.
pub fn compile_to_cpp(source: &str, file_name: &str) -> Result<String, String> {
    let render = |e: crate::diagnostics::CompileError| e.render(file_name, source);
    let tokens = Lexer::new(source).tokenize().map_err(render)?;
    let mut program = Parser::new(tokens).parse_program().map_err(render)?;
    sema::check_program(&mut program).map_err(render)?;
    Ok(codegen::generate(&program, file_name))
}

/// Picks the host C++ compiler.
pub fn find_cxx(explicit: Option<&str>) -> Result<String, String> {
    if let Some(cxx) = explicit {
        return Ok(cxx.to_string());
    }
    if let Ok(cxx) = std::env::var("CXX") {
        if !cxx.trim().is_empty() {
            return Ok(cxx);
        }
    }
    for candidate in ["clang++", "g++"] {
        let ok = Command::new(candidate)
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if ok {
            return Ok(candidate.to_string());
        }
    }
    Err("no C++ compiler found: install clang++ or g++, or set $CXX".into())
}

pub fn cxx_flags(portable: bool) -> Vec<&'static str> {
    let mut flags = vec![
        "-std=c++20",
        "-O3",
        "-fno-exceptions",
        "-fno-rtti",
        "-fno-plt",
        "-Wall",
        "-Wno-unused-variable",
    ];
    if !portable {
        flags.push("-march=native");
    }
    flags
}

/// Compiles a `.c2` file all the way to a native executable at `output`.
pub fn build_file(input: &Path, output: &Path, opts: &BuildOptions) -> Result<(), String> {
    let source = std::fs::read_to_string(input)
        .map_err(|e| format!("error: cannot read `{}`: {e}", input.display()))?;
    let file_name = input.display().to_string();
    let cpp = compile_to_cpp(&source, &file_name)?;

    let cpp_path = if opts.keep_cpp {
        output.with_extension("cpp")
    } else {
        temp_path(output, "cpp")
    };
    std::fs::write(&cpp_path, cpp)
        .map_err(|e| format!("error: cannot write `{}`: {e}", cpp_path.display()))?;

    let cxx = find_cxx(opts.cxx.as_deref())?;
    let result = Command::new(&cxx)
        .args(cxx_flags(opts.portable))
        .arg(&cpp_path)
        .arg("-o")
        .arg(output)
        .output();
    if !opts.keep_cpp {
        let _ = std::fs::remove_file(&cpp_path);
    }
    let out = result.map_err(|e| format!("error: failed to run `{cxx}`: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "error: C++ backend (`{cxx}`) failed — this is a c2c bug, please report it\n{}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(())
}

/// A unique scratch path in the system temp directory.
pub fn temp_path(hint: &Path, ext: &str) -> PathBuf {
    let stem = hint.file_stem().and_then(|s| s.to_str()).unwrap_or("c2");
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let name = format!("c2c-{stem}-{}-{nanos}.{ext}", std::process::id());
    std::env::temp_dir().join(name)
}
