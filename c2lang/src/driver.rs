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
    /// Never link OpenMP; `parallel for` then uses the runtime's `std::thread` fallback.
    pub no_openmp: bool,
}

/// How `parallel for` loops were compiled.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParallelBackend {
    /// The program has no `parallel for`.
    None,
    OpenMp,
    StdThread,
}

impl ParallelBackend {
    pub fn describe(self) -> &'static str {
        match self {
            ParallelBackend::None => "none",
            ParallelBackend::OpenMp => "OpenMP",
            ParallelBackend::StdThread => "std::thread",
        }
    }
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
        "-pthread",
        // Honour `#pragma omp simd` even without an OpenMP runtime.
        "-fopenmp-simd",
        "-Wall",
        "-Wno-unused-variable",
        "-Wno-unknown-pragmas",
    ];
    if !portable {
        flags.push("-march=native");
    }
    flags
}

/// True if `cxx` can compile and link an OpenMP program.
pub fn supports_openmp(cxx: &str) -> bool {
    let src = temp_path(Path::new("omp-probe"), "cpp");
    let exe = temp_path(Path::new("omp-probe"), "bin");
    let probe = "int main() { int s = 0;\n#pragma omp parallel for reduction(+:s)\n\
                 for (int i = 0; i < 4; ++i) s += i;\nreturn s == 6 ? 0 : 1; }\n";
    let ok = std::fs::write(&src, probe).is_ok()
        && Command::new(cxx)
            .args(["-fopenmp", "-x", "c++"])
            .arg(&src)
            .arg("-o")
            .arg(&exe)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
    let _ = std::fs::remove_file(&src);
    let _ = std::fs::remove_file(&exe);
    ok
}

/// Compiles a `.c2` file all the way to a native executable at `output`.
pub fn build_file(input: &Path, output: &Path, opts: &BuildOptions) -> Result<ParallelBackend, String> {
    let source = std::fs::read_to_string(input)
        .map_err(|e| format!("error: cannot read `{}`: {e}", input.display()))?;
    let file_name = input.display().to_string();
    let cpp = compile_to_cpp(&source, &file_name)?;

    let cpp_path = if opts.keep_cpp {
        output.with_extension("cpp")
    } else {
        temp_path(output, "cpp")
    };
    let uses_parallel = cpp.contains("#pragma omp parallel");
    std::fs::write(&cpp_path, cpp)
        .map_err(|e| format!("error: cannot write `{}`: {e}", cpp_path.display()))?;

    let (cxx, backend) = choose_backend(opts, uses_parallel)?;
    let mut cmd = Command::new(&cxx);
    cmd.args(cxx_flags(opts.portable));
    if backend == ParallelBackend::OpenMp {
        cmd.arg("-fopenmp");
    }
    let result = cmd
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
    Ok(backend)
}

/// Picks the C++ compiler and parallel backend. With no explicit compiler (`--cxx` or
/// `$CXX`), a program using `parallel for` prefers the first candidate that has OpenMP.
fn choose_backend(opts: &BuildOptions, uses_parallel: bool) -> Result<(String, ParallelBackend), String> {
    let explicit = opts.cxx.clone().or_else(|| std::env::var("CXX").ok().filter(|c| !c.trim().is_empty()));
    if !uses_parallel {
        return Ok((find_cxx(explicit.as_deref())?, ParallelBackend::None));
    }
    if !opts.no_openmp {
        let candidates = match &explicit {
            Some(cxx) => vec![cxx.clone()],
            None => vec!["clang++".to_string(), "g++".to_string()],
        };
        if let Some(cxx) = candidates.into_iter().find(|c| supports_openmp(c)) {
            return Ok((cxx, ParallelBackend::OpenMp));
        }
    }
    Ok((find_cxx(explicit.as_deref())?, ParallelBackend::StdThread))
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
