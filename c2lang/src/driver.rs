//! Compilation pipeline: module loading (`import`), front end, code generation and the
//! host C++ compiler invocation.

use crate::ast::{Module, Program};
use crate::codegen::{self, Options};
use crate::diagnostics::CompileError;
use crate::source::SourceMap;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Options of the native build step.
#[derive(Debug, Clone, Default)]
pub struct BuildOptions {
    /// Explicit C++ compiler; falls back to `$CXX`, then `clang++`, then `g++`.
    pub cxx: Option<String>,
    /// Omit `-march=native`.
    pub portable: bool,
    /// Keep the generated source next to the executable.
    pub keep_cpp: bool,
    /// Compile `parallel for` with OpenMP (if the compiler supports it).
    pub openmp: bool,
    /// Extra libraries to link (`-l name`).
    pub libs: Vec<String>,
    pub codegen: Options,
}

/// Loads `main` and everything it imports (transitively, each file once). Import paths
/// are relative to the importing file. Only the main file may contain statements.
pub fn load(main: &Path) -> Result<(Program, SourceMap), String> {
    let mut sources = SourceMap::default();
    let mut modules = Vec::new();
    let mut seen: Vec<PathBuf> = Vec::new();
    let mut queue = vec![(main.to_path_buf(), None)];
    while let Some((path, from)) = queue.pop() {
        let key = std::fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        let text = std::fs::read_to_string(&path).map_err(|e| match from {
            Some(err) => render_with(err, &sources, &format!("cannot read `{}`: {e}", path.display())),
            None => format!("error: cannot read `{}`: {e}", path.display()),
        })?;
        let id = sources.add(path.display().to_string(), text);
        let module = parse(sources.text(id), id).map_err(|e| e.render(&sources))?;
        if !modules.is_empty() {
            if let Some(s) = module.stmts.first() {
                let e = CompileError::new("imported files may only contain declarations (fn, struct, const, extern)", s.span());
                return Err(e.render(&sources));
            }
        }
        let dir = path.parent().map(Path::to_path_buf).unwrap_or_default();
        for (import, span) in module.imports.iter().rev() {
            queue.push((dir.join(import), Some(CompileError::new("", *span))));
        }
        modules.push(module);
    }
    Ok((merge(modules), sources))
}

fn render_with(at: CompileError, sources: &SourceMap, msg: &str) -> String {
    CompileError::new(msg, at.span).render(sources)
}

fn parse(text: &str, file: u32) -> crate::diagnostics::Result<Module> {
    crate::parser::parse_module(crate::lexer::tokenize(text, file)?)
}

/// Merges parsed modules into one program; the first module is the main file.
pub fn merge(modules: Vec<Module>) -> Program {
    let mut p = Program::default();
    for (i, m) in modules.into_iter().enumerate() {
        p.fns.extend(m.fns);
        p.externs.extend(m.externs);
        p.structs.extend(m.structs);
        p.consts.extend(m.consts);
        if i == 0 {
            p.main = m.stmts;
        }
    }
    p
}

/// Front end + code generation. Errors are rendered diagnostics.
pub fn compile_to_cpp(input: &Path, opts: &Options) -> Result<String, String> {
    let (mut program, sources) = load(input)?;
    crate::sema::check_program(&mut program).map_err(|e| e.render(&sources))?;
    Ok(codegen::generate(&program, &sources, opts))
}

/// The fusion plan of every tensor expression (`c2c emit --ir`).
pub fn describe_ir(input: &Path) -> Result<String, String> {
    let (mut program, sources) = load(input)?;
    crate::sema::check_program(&mut program).map_err(|e| e.render(&sources))?;
    let mut out = String::new();
    let mut visit = |e: &crate::ast::Expr| {
        let g = crate::ir::lower(e);
        let plan = crate::ir::fuse(&g);
        out += &format!("{}:{}: {}\n", sources.path(e.span.file), e.span.line, e.ty());
        out += &crate::ir::describe(&g, &plan);
    };
    for f in &program.fns {
        crate::ir::walk::stmts(&f.body, &mut visit);
    }
    crate::ir::walk::stmts(&program.main, &mut visit);
    if out.is_empty() {
        out.push_str("(no tensor expressions)\n");
    }
    Ok(out)
}

pub fn find_cxx(explicit: Option<&str>) -> Result<String, String> {
    if let Some(cxx) = explicit {
        return Ok(cxx.to_string());
    }
    if let Ok(cxx) = std::env::var("CXX") {
        if !cxx.trim().is_empty() {
            return Ok(cxx);
        }
    }
    ["clang++", "g++"]
        .into_iter()
        .find(|c| Command::new(c).arg("--version").output().map(|o| o.status.success()).unwrap_or(false))
        .map(str::to_string)
        .ok_or_else(|| "error: no C++ compiler found: install clang++ or g++, or set $CXX".into())
}

pub fn cxx_flags(portable: bool, debug: bool) -> Vec<&'static str> {
    let mut flags = vec![
        "-std=c++20",
        "-fno-exceptions",
        "-fno-rtti",
        "-pthread",
        "-fopenmp-simd",
        "-ffp-contract=fast",
        "-Wno-unknown-pragmas",
    ];
    flags.extend(if debug { ["-O1", "-g"] } else { ["-O3", "-DNDEBUG"] });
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

/// Compiles a `.c2` program to a native executable; returns a description of the
/// parallel backend used.
pub fn build_file(input: &Path, output: &Path, opts: &BuildOptions) -> Result<&'static str, String> {
    let code = compile_to_cpp(input, &opts.codegen)?;
    let cuda = opts.codegen.cuda;
    let ext = if cuda { "cu" } else { "cpp" };
    let src_path = if opts.keep_cpp || cuda { output.with_extension(ext) } else { temp_path(output, ext) };
    std::fs::write(&src_path, code).map_err(|e| format!("error: cannot write `{}`: {e}", src_path.display()))?;
    let explicit = opts.cxx.clone().or_else(|| std::env::var("CXX").ok().filter(|c| !c.trim().is_empty()));
    let (cxx, backend) = if cuda {
        ("nvcc".to_string(), "CUDA")
    } else if opts.openmp {
        let candidates = match &explicit {
            Some(c) => vec![c.clone()],
            None => vec!["clang++".to_string(), "g++".to_string()],
        };
        match candidates.into_iter().find(|c| supports_openmp(c)) {
            Some(c) => (c, "OpenMP"),
            None => (find_cxx(explicit.as_deref())?, "thread pool (OpenMP unavailable)"),
        }
    } else {
        (find_cxx(explicit.as_deref())?, "thread pool")
    };
    let mut cmd = Command::new(&cxx);
    if cuda {
        cmd.args(["-std=c++20", "-O3", "-x", "cu", "--expt-relaxed-constexpr", "-Xcompiler", "-pthread"]);
    } else {
        cmd.args(cxx_flags(opts.portable, opts.codegen.debug));
        if backend == "OpenMP" {
            cmd.arg("-fopenmp");
        }
    }
    cmd.arg(&src_path).arg("-o").arg(output);
    for lib in &opts.libs {
        cmd.arg(format!("-l{lib}"));
    }
    let result = cmd.output();
    if !opts.keep_cpp && !cuda {
        let _ = std::fs::remove_file(&src_path);
    }
    let out = result.map_err(|e| {
        let hint = if cuda { " (install the CUDA toolkit, or use `c2c emit --target cuda`)" } else { "" };
        format!("error: failed to run `{cxx}`: {e}{hint}")
    })?;
    if !out.status.success() {
        return Err(format!(
            "error: C++ backend (`{cxx}`) failed — this is a c2c bug, please report it\n{}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(backend)
}

/// A unique scratch path in the system temp directory.
pub fn temp_path(hint: &Path, ext: &str) -> PathBuf {
    let stem = hint.file_stem().and_then(|s| s.to_str()).unwrap_or("c2");
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    std::env::temp_dir().join(format!("c2c-{stem}-{}-{nanos}.{ext}", std::process::id()))
}
