//! Compiler diagnostics: a single error type with pretty, source-annotated output.

use crate::token::Span;
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub struct CompileError {
    pub message: String,
    pub span: Span,
}

impl CompileError {
    pub fn new(message: impl Into<String>, span: Span) -> Self {
        CompileError { message: message.into(), span }
    }

    /// Render as `file:line:col: error: msg` followed by the source line and a caret.
    pub fn render(&self, file: &str, source: &str) -> String {
        let Span { line, col } = self.span;
        let mut out = format!("{file}:{line}:{col}: error: {}\n", self.message);
        if let Some(text) = source.lines().nth(line.saturating_sub(1)) {
            let gutter = format!("{line:>4} | ");
            out.push_str(&format!("{gutter}{text}\n"));
            let pad = " ".repeat(gutter.len() + col.saturating_sub(1));
            out.push_str(&format!("{pad}^\n"));
        }
        out
    }
}

impl fmt::Display for CompileError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}:{}: {}", self.span.line, self.span.col, self.message)
    }
}

pub type Result<T> = std::result::Result<T, CompileError>;
