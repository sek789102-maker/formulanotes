//! Code generation: typed AST (+ fused tensor kernels from `ir`) → one C++20 translation
//! unit (or CUDA C++ with `--target cuda`) that starts with the embedded runtime.
//!
//! Files: `mod.rs` (state, output helpers), `types.rs` (C++ types, literals, math),
//! `items.rs` (structs, consts, functions, main), `stmt.rs`, `loops.rs`, `expr.rs`,
//! `tensor.rs` (tensor values, conversions, stores), `kernels.rs` (IR plan → loops/GEMM).

mod expr;
mod items;
mod kernels;
mod loops;
mod stmt;
mod tensor;
#[cfg(test)]
mod tests;
mod types;

use crate::ast::Program;
use crate::source::SourceMap;
use crate::token::Span;
use crate::types::Type;
use std::collections::HashMap;
use std::fmt::Write;

#[derive(Debug, Clone, Default)]
pub struct Options {
    /// Runtime bounds checks on every tensor index.
    pub debug: bool,
    /// Emit CUDA C++ (`__global__` kernels, `<<<>>>` launches) instead of CPU emulation.
    pub cuda: bool,
    /// Emit `#line` directives mapping back to the `.c2` sources.
    pub line_directives: bool,
}

/// Signature information codegen needs at call sites.
#[derive(Debug, Clone)]
struct Sig {
    params: Vec<Type>,
    is_extern: bool,
}

struct Gen<'a> {
    out: String,
    indent: usize,
    tmp: usize,
    opts: &'a Options,
    sources: &'a SourceMap,
    structs: HashMap<String, Vec<(String, Type)>>,
    sigs: HashMap<String, Sig>,
    /// Return type of the function being generated (`None` in main).
    ret: Option<Type>,
    in_kernel: bool,
    /// Block depth inside the current function (0 = body / top level of main).
    depth: usize,
    /// Destination of the compound tensor assignment being generated (`x` in `x += y`).
    self_leaf: Option<String>,
}

pub fn generate(program: &Program, sources: &SourceMap, opts: &Options) -> String {
    let mut g = Gen {
        out: String::with_capacity(128 * 1024),
        indent: 0,
        tmp: 0,
        opts,
        sources,
        structs: HashMap::new(),
        sigs: HashMap::new(),
        ret: None,
        in_kernel: false,
        depth: 0,
        self_leaf: None,
    };
    g.program(program);
    g.out
}

impl Gen<'_> {
    fn line(&mut self, text: &str) {
        for _ in 0..self.indent {
            self.out.push_str("    ");
        }
        self.out.push_str(text);
        self.out.push('\n');
    }

    /// A preprocessor line at column 0.
    fn raw(&mut self, text: &str) {
        self.out.push_str(text);
        self.out.push('\n');
    }

    fn fresh(&mut self, what: &str) -> String {
        self.tmp += 1;
        format!("c2_{what}{}", self.tmp)
    }

    /// Runs `f` with an empty output buffer and returns what it wrote.
    fn capture(&mut self, f: impl FnOnce(&mut Self)) -> String {
        let saved = std::mem::take(&mut self.out);
        f(self);
        std::mem::replace(&mut self.out, saved)
    }

    /// `"file.c2", line` — the arguments runtime checks use to report a location.
    fn loc(&self, span: Span) -> String {
        format!("{}, {}", c_string(&self.path(span)), span.line)
    }

    fn path(&self, span: Span) -> String {
        if !self.sources.is_empty() && (span.file as usize) < self.sources.len() {
            self.sources.path(span.file).to_string()
        } else {
            "<input>".to_string()
        }
    }

    fn line_directive(&mut self, span: Span) {
        if self.opts.line_directives && span.line > 0 {
            let text = format!("#line {} {}", span.line, c_string(&self.path(span)));
            self.raw(&text);
        }
    }

}

pub fn var_name(name: &str) -> String {
    format!("v_{name}")
}

pub fn field_name(name: &str) -> String {
    format!("m_{name}")
}

pub fn fn_name(name: &str) -> String {
    format!("f_{name}")
}

pub fn struct_name(name: &str) -> String {
    format!("s_{name}")
}

/// Encodes text as a C++ string literal. Non-printable / non-ASCII bytes become 3-digit
/// octal escapes (so a following digit can never extend the escape).
pub fn c_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for &b in s.as_bytes() {
        match b {
            b'"' => out.push_str("\\\""),
            b'\\' => out.push_str("\\\\"),
            b'\n' => out.push_str("\\n"),
            b'\t' => out.push_str("\\t"),
            b'?' => out.push_str("\\?"),
            0x20..=0x7e => out.push(b as char),
            _ => {
                let _ = write!(out, "\\{b:03o}");
            }
        }
    }
    out.push('"');
    out
}
