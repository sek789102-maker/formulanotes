//! Recursive-descent parser: tokens → `ast::Module`.
//!
//! Layout: this file holds token helpers and top-level items; `types.rs` parses type
//! expressions, `stmt.rs` statements and `expr.rs` expressions (precedence climbing).
//! Contextual keywords (`parallel`, `simd`, `reduce`, `launch`, `tensor`, `vec`, `atomic`,
//! `device`, `volatile`, `mut`, `kernel`) stay usable as identifiers elsewhere.

mod expr;
mod stmt;
#[cfg(test)]
mod tests;
mod types;

use crate::ast::{ConstDecl, ExternFn, FieldDecl, FnDecl, Module, Param, StructDecl};
use crate::diagnostics::{err, CompileError, Result};
use crate::token::{Kw, Span, Sym, Token, TokenKind};

pub struct Parser {
    tokens: Vec<Token>,
    pos: usize,
    /// Set while parsing `if`/`while`/`for` headers, where `Name {` starts a block.
    no_struct_lit: bool,
}

pub fn parse_module(tokens: Vec<Token>) -> Result<Module> {
    Parser { tokens, pos: 0, no_struct_lit: false }.module()
}

impl Parser {
    // ---- token helpers -------------------------------------------------

    fn peek(&self) -> &Token {
        &self.tokens[self.pos]
    }

    fn kind_at(&self, offset: usize) -> &TokenKind {
        let idx = (self.pos + offset).min(self.tokens.len() - 1);
        &self.tokens[idx].kind
    }

    fn span(&self) -> Span {
        self.peek().span
    }

    fn at(&self, sym: Sym) -> bool {
        self.peek().kind == TokenKind::Sym(sym)
    }

    fn at_kw(&self, kw: Kw) -> bool {
        self.peek().kind == TokenKind::Kw(kw)
    }

    fn at_ident(&self, word: &str) -> bool {
        matches!(&self.peek().kind, TokenKind::Ident(n) if n == word)
    }

    fn sym_at(&self, offset: usize, sym: Sym) -> bool {
        self.kind_at(offset) == &TokenKind::Sym(sym)
    }

    fn advance(&mut self) -> Token {
        let tok = self.tokens[self.pos].clone();
        if tok.kind != TokenKind::Eof {
            self.pos += 1;
        }
        tok
    }

    fn eat(&mut self, sym: Sym) -> bool {
        let hit = self.at(sym);
        if hit {
            self.advance();
        }
        hit
    }

    fn eat_kw(&mut self, kw: Kw) -> bool {
        let hit = self.at_kw(kw);
        if hit {
            self.advance();
        }
        hit
    }

    fn expect(&mut self, sym: Sym, what: &str) -> Result<Span> {
        if self.at(sym) {
            Ok(self.advance().span)
        } else {
            Err(self.unexpected(what))
        }
    }

    fn expect_kw(&mut self, kw: Kw, what: &str) -> Result<Span> {
        if self.at_kw(kw) {
            Ok(self.advance().span)
        } else {
            Err(self.unexpected(what))
        }
    }

    fn unexpected(&self, what: &str) -> CompileError {
        let tok = self.peek();
        CompileError::new(format!("expected {what}, found {}", tok.kind.describe()), tok.span)
    }

    fn ident(&mut self, what: &str) -> Result<(String, Span)> {
        match self.peek().kind.clone() {
            TokenKind::Ident(name) => Ok((name, self.advance().span)),
            _ => Err(self.unexpected(what)),
        }
    }

    fn string(&mut self, what: &str) -> Result<String> {
        match self.peek().kind.clone() {
            TokenKind::Str(s) => {
                self.advance();
                Ok(s)
            }
            _ => Err(self.unexpected(what)),
        }
    }

    // ---- items ---------------------------------------------------------

    fn module(mut self) -> Result<Module> {
        let mut m = Module::default();
        while self.peek().kind != TokenKind::Eof {
            let start = self.span();
            if self.eat_kw(Kw::Import) {
                let path = self.string("a file path string after `import`")?;
                self.expect(Sym::Semi, "`;`")?;
                m.imports.push((path, start));
            } else if self.at_kw(Kw::Fn) || self.at_kw(Kw::Inline) {
                let inline = self.eat_kw(Kw::Inline);
                m.fns.push(self.fn_decl(inline, false, start)?);
            } else if self.at(Sym::At) {
                self.advance();
                let (attr, span) = self.ident("an attribute name")?;
                if attr != "kernel" {
                    return err(format!("unknown attribute `@{attr}` (expected `@kernel`)"), span);
                }
                m.fns.push(self.fn_decl(false, true, start)?);
            } else if self.eat_kw(Kw::Extern) {
                m.externs.push(self.extern_fn(start)?);
            } else if self.eat_kw(Kw::Struct) {
                m.structs.push(self.struct_decl(start)?);
            } else if self.eat_kw(Kw::Const) {
                let (name, _) = self.ident("a constant name")?;
                let ty = if self.eat(Sym::Colon) { Some(self.type_expr()?) } else { None };
                self.expect(Sym::Assign, "`=`")?;
                let value = self.expr()?;
                self.expect(Sym::Semi, "`;`")?;
                m.consts.push(ConstDecl { name, ty, resolved: None, value, span: start });
            } else {
                m.stmts.push(self.stmt()?);
            }
        }
        Ok(m)
    }

    fn params(&mut self) -> Result<Vec<Param>> {
        self.expect(Sym::LParen, "`(`")?;
        let mut params = Vec::new();
        while !self.at(Sym::RParen) {
            let (name, span) = self.ident("a parameter name")?;
            self.expect(Sym::Colon, "`:` and a parameter type")?;
            let ty = self.type_expr()?;
            params.push(Param { name, ty, resolved: None, span });
            if !self.eat(Sym::Comma) {
                break;
            }
        }
        self.expect(Sym::RParen, "`)` or `,`")?;
        Ok(params)
    }

    fn fn_decl(&mut self, inline: bool, kernel: bool, span: Span) -> Result<FnDecl> {
        self.expect_kw(Kw::Fn, "`fn`")?;
        let (name, _) = self.ident("a function name")?;
        let params = self.params()?;
        let ret = if self.eat(Sym::Arrow) { Some(self.type_expr()?) } else { None };
        let body = self.block()?;
        Ok(FnDecl { name, params, ret, ret_resolved: None, body, inline, kernel, span })
    }

    fn extern_fn(&mut self, span: Span) -> Result<ExternFn> {
        let abi_span = self.span();
        let abi = self.string("`\"C\"` after `extern`")?;
        if abi != "C" {
            return err(format!("unsupported ABI `{abi}` (only `extern \"C\"`)"), abi_span);
        }
        self.expect_kw(Kw::Fn, "`fn`")?;
        let (name, _) = self.ident("a function name")?;
        let params = self.params()?;
        let ret = if self.eat(Sym::Arrow) { Some(self.type_expr()?) } else { None };
        self.expect(Sym::Semi, "`;` (extern functions have no body)")?;
        Ok(ExternFn { name, params, ret, ret_resolved: None, span })
    }

    fn struct_decl(&mut self, span: Span) -> Result<StructDecl> {
        let (name, _) = self.ident("a struct name")?;
        self.expect(Sym::LBrace, "`{`")?;
        let mut fields = Vec::new();
        while !self.at(Sym::RBrace) {
            let (fname, fspan) = self.ident("a field name")?;
            self.expect(Sym::Colon, "`:` and a field type")?;
            let ty = self.type_expr()?;
            fields.push(FieldDecl { name: fname, ty, resolved: None, span: fspan });
            if !self.eat(Sym::Comma) {
                break;
            }
        }
        self.expect(Sym::RBrace, "`}` or `,`")?;
        Ok(StructDecl { name, fields, span })
    }
}
