//! Compiler diagnostics: a single error type with pretty, source-annotated output.

use crate::source::SourceMap;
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
    pub fn render(&self, sources: &SourceMap) -> String {
        let Span { file, line, col } = self.span;
        let path = sources.path(file);
        let mut out = format!("{path}:{line}:{col}: error: {}\n", self.message);
        if let Some(text) = sources.text(file).lines().nth(line.saturating_sub(1) as usize) {
            let gutter = format!("{line:>4} | ");
            out.push_str(&format!("{gutter}{text}\n"));
            let pad = " ".repeat(gutter.len() + (col as usize).saturating_sub(1));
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

/// Shorthand for an `Err(CompileError)`.
pub fn err<T>(message: impl Into<String>, span: Span) -> Result<T> {
    Err(CompileError::new(message, span))
}
