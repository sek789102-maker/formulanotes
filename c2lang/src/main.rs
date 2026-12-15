//! `c2c` — the C// (C-Slash-Slash) compiler command-line interface.

mod ast;
mod codegen;
mod diagnostics;
mod driver;
mod lexer;
mod parser;
mod runtime;
mod sema;
mod token;
mod types;

use driver::BuildOptions;
use std::path::{Path, PathBuf};
use std::process::{exit, Command};

const USAGE: &str = "\
c2c — the C// (C-Slash-Slash) compiler

USAGE:
    c2c build <file.c2> [-o <output>] [options]   Compile to a native executable
    c2c run   <file.c2> [options]                 Compile and run immediately
    c2c emit  <file.c2>                           Print the generated C++20 code

OPTIONS:
    -o <path>        Output executable (default: input name without extension)
    --cxx <compiler> Use a specific C++ compiler (default: $CXX, clang++, g++)
    --portable       Do not tune for the host CPU (omit -march=native)
    --keep-cpp       Keep the generated .cpp next to the executable
    --no-openmp      Use the built-in std::thread runtime for `parallel for`
                     (default: OpenMP when the C++ compiler supports it)
    -h, --help       Show this help
    -V, --version    Show the compiler version
";

struct Cli {
    command: String,
    input: PathBuf,
    output: Option<PathBuf>,
    opts: BuildOptions,
}

fn parse_args(args: &[String]) -> Result<Cli, String> {
    let mut iter = args.iter();
    let command = iter.next().ok_or("missing command")?.clone();
    let mut input = None;
    let mut output = None;
    let mut opts = BuildOptions::default();
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "-o" => output = Some(PathBuf::from(iter.next().ok_or("`-o` needs a path")?)),
            "--cxx" => opts.cxx = Some(iter.next().ok_or("`--cxx` needs a compiler")?.clone()),
            "--portable" => opts.portable = true,
            "--keep-cpp" => opts.keep_cpp = true,
            "--no-openmp" => opts.no_openmp = true,
            flag if flag.starts_with('-') => return Err(format!("unknown option `{flag}`")),
            path if input.is_none() => input = Some(PathBuf::from(path)),
            extra => return Err(format!("unexpected argument `{extra}`")),
        }
    }
    let input = input.ok_or("missing input file")?;
    if input.extension().and_then(|e| e.to_str()) != Some("c2") {
        return Err(format!("`{}` is not a .c2 file", input.display()));
    }
    Ok(Cli { command, input, output, opts })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        None | Some("-h") | Some("--help") | Some("help") => {
            print!("{USAGE}");
            return;
        }
        Some("-V") | Some("--version") => {
            println!("c2c {}", env!("CARGO_PKG_VERSION"));
            return;
        }
        _ => {}
    }
    let cli = parse_args(&args).unwrap_or_else(|e| {
        eprintln!("error: {e}\n\n{USAGE}");
        exit(2);
    });
    let code = match cli.command.as_str() {
        "build" => cmd_build(&cli),
        "run" => cmd_run(&cli),
        "emit" => cmd_emit(&cli),
        other => {
            eprintln!("error: unknown command `{other}`\n\n{USAGE}");
            2
        }
    };
    exit(code);
}

fn report(msg: &str) -> i32 {
    eprint!("{msg}");
    if !msg.ends_with('\n') {
        eprintln!();
    }
    1
}

fn cmd_build(cli: &Cli) -> i32 {
    let output = cli.output.clone().unwrap_or_else(|| cli.input.with_extension(""));
    match driver::build_file(&cli.input, &output, &cli.opts) {
        Ok(backend) => {
            match backend {
                driver::ParallelBackend::None => println!("c2c: built {}", output.display()),
                b => println!("c2c: built {} (parallel backend: {})", output.display(), b.describe()),
            }
            0
        }
        Err(e) => report(&e),
    }
}

fn cmd_run(cli: &Cli) -> i32 {
    let exe = cli.output.clone().unwrap_or_else(|| driver::temp_path(&cli.input, "bin"));
    if let Err(e) = driver::build_file(&cli.input, &exe, &cli.opts) {
        return report(&e);
    }
    let status = Command::new(absolute(&exe)).status();
    if cli.output.is_none() {
        let _ = std::fs::remove_file(&exe);
    }
    match status {
        Ok(s) => s.code().unwrap_or(1),
        Err(e) => report(&format!("error: cannot execute `{}`: {e}", exe.display())),
    }
}

fn cmd_emit(cli: &Cli) -> i32 {
    let file_name = cli.input.display().to_string();
    let source = match std::fs::read_to_string(&cli.input) {
        Ok(s) => s,
        Err(e) => return report(&format!("error: cannot read `{file_name}`: {e}")),
    };
    match driver::compile_to_cpp(&source, &file_name) {
        Ok(cpp) => {
            print!("{cpp}");
            0
        }
        Err(e) => report(&e),
    }
}

fn absolute(p: &Path) -> PathBuf {
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir().map(|d| d.join(p)).unwrap_or_else(|_| p.to_path_buf())
    }
}
