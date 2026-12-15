//! Sema unit tests, split by topic. `check` runs lexer + parser + sema on one file.

mod lang;
mod ownership;
mod tensors;

use crate::diagnostics::CompileError;

pub fn check(src: &str) -> Result<crate::ast::Program, CompileError> {
    let tokens = crate::lexer::tokenize(src, 0)?;
    let module = crate::parser::parse_module(tokens)?;
    let mut program = crate::driver::merge(vec![module]);
    super::check_program(&mut program)?;
    Ok(program)
}

/// Asserts that `src` fails with a message containing `needle`.
#[track_caller]
pub fn fails(src: &str, needle: &str) {
    match check(src) {
        Ok(_) => panic!("expected error containing `{needle}`, but it compiled:\n{src}"),
        Err(e) => assert!(e.message.contains(needle), "expected `{needle}`, got `{}`", e.message),
    }
}

#[track_caller]
pub fn passes(src: &str) {
    if let Err(e) = check(src) {
        panic!("unexpected error `{}` at {}:{} in:\n{src}", e.message, e.span.line, e.span.col);
    }
}
