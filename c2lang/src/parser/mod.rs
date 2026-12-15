//! Recursive-descent parser. Statements and types live here; expressions in `expr.rs`.
//!
//! Grammar (v0.2):
//! ```text
//! program  := stmt*
//! stmt     := ("let" | "var") IDENT (":" type)? ("=" expr)? ";"
//!           | "print" "(" (expr ("," expr)*)? ")" ";"
//!           | place ("=" | "+=" | "-=" | "*=" | "/=") expr ";"
//!           | ("parallel" | "simd")? "for" IDENT "in" expr ".." expr reduce? block
//! place    := IDENT ("[" expr ("," expr)* "]")?
//! reduce   := "reduce" "(" ("+"|"*") ":" IDENT ("," ("+"|"*") ":" IDENT)* ")"
//! block    := "{" stmt* "}"
//! type     := SCALAR | "tensor" "<" SCALAR "," "[" INT ("," INT)* "]" ">"
//! ```
//! (`parallel`, `simd`, `reduce` and `tensor` are contextual keywords.)

mod expr;
#[cfg(test)]
mod tests;

use crate::ast::{BinOp, ForLoop, LoopMode, Place, Program, Reduction, Stmt, TensorType, Type};
use crate::diagnostics::{CompileError, Result};
use crate::token::{Span, Token, TokenKind};

pub struct Parser {
    tokens: Vec<Token>,
    pos: usize,
}

impl Parser {
    pub fn new(tokens: Vec<Token>) -> Self {
        Parser { tokens, pos: 0 }
    }

    pub fn parse_program(mut self) -> Result<Program> {
        let mut stmts = Vec::new();
        while !self.at(&TokenKind::Eof) {
            stmts.push(self.stmt()?);
        }
        Ok(Program { stmts })
    }

    // ---- token helpers -------------------------------------------------

    fn peek(&self) -> &Token {
        &self.tokens[self.pos]
    }

    fn peek_kind_at(&self, offset: usize) -> &TokenKind {
        let idx = (self.pos + offset).min(self.tokens.len() - 1);
        &self.tokens[idx].kind
    }

    fn at(&self, kind: &TokenKind) -> bool {
        &self.peek().kind == kind
    }

    fn at_ident(&self, word: &str) -> bool {
        matches!(&self.peek().kind, TokenKind::Ident(n) if n == word)
    }

    fn advance(&mut self) -> Token {
        let tok = self.tokens[self.pos].clone();
        if tok.kind != TokenKind::Eof {
            self.pos += 1;
        }
        tok
    }

    fn eat(&mut self, kind: &TokenKind) -> bool {
        if self.at(kind) {
            self.advance();
            true
        } else {
            false
        }
    }

    fn expect(&mut self, kind: TokenKind, what: &str) -> Result<Token> {
        if self.at(&kind) {
            Ok(self.advance())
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
            TokenKind::Ident(name) => {
                let span = self.advance().span;
                Ok((name, span))
            }
            _ => Err(self.unexpected(what)),
        }
    }

    // ---- types ---------------------------------------------------------

    fn type_name(&mut self) -> Result<Type> {
        if self.at_ident("tensor") && self.peek_kind_at(1) == &TokenKind::Lt {
            return self.tensor_type();
        }
        let (name, span) = self.ident("a type name")?;
        Type::from_name(&name).ok_or_else(|| CompileError::new(format!("unknown type `{name}`"), span))
    }

    fn tensor_type(&mut self) -> Result<Type> {
        let span = self.advance().span; // `tensor`
        self.expect(TokenKind::Lt, "`<`")?;
        let elem_span = self.peek().span;
        let elem = self.type_name()?;
        self.expect(TokenKind::Comma, "`,` after the tensor element type")?;
        self.expect(TokenKind::LBracket, "`[` to start the tensor shape")?;
        let mut dims = Vec::new();
        loop {
            match self.peek().kind {
                TokenKind::Int(0) => {
                    return Err(CompileError::new("tensor dimensions must be > 0", self.peek().span))
                }
                TokenKind::Int(d) => {
                    self.advance();
                    dims.push(d);
                }
                _ => return Err(self.unexpected("a constant tensor dimension")),
            }
            if !self.eat(&TokenKind::Comma) {
                break;
            }
        }
        self.expect(TokenKind::RBracket, "`]` or `,`")?;
        // `tensor<f32, [4]>= x` lexes `>=`; split it into `>` + `=`.
        if self.at(&TokenKind::GtEq) {
            self.tokens[self.pos].kind = TokenKind::Assign;
        } else {
            self.expect(TokenKind::Gt, "`>` to close the tensor type")?;
        }
        if !elem.is_numeric() {
            return Err(CompileError::new(format!("tensor elements must be numeric, not `{elem}`"), elem_span));
        }
        let tensor = TensorType::new(elem, &dims).ok_or_else(|| {
            CompileError::new(format!("tensor rank must be 1..={}", crate::types::MAX_RANK), span)
        })?;
        if tensor.len().is_none() {
            return Err(CompileError::new("tensor is too large", span));
        }
        Ok(Type::Tensor(tensor))
    }

    // ---- statements ----------------------------------------------------

    fn stmt(&mut self) -> Result<Stmt> {
        let start = self.peek().span;
        let next_is = |p: &Parser, k: TokenKind| p.peek_kind_at(1) == &k;
        match self.peek().kind.clone() {
            TokenKind::Let | TokenKind::Var => self.decl(start),
            TokenKind::For => self.for_loop(LoopMode::Seq, start),
            TokenKind::Ident(w) if w == "parallel" && next_is(self, TokenKind::For) => {
                self.advance();
                self.for_loop(LoopMode::Parallel, start)
            }
            TokenKind::Ident(w) if w == "simd" && next_is(self, TokenKind::For) => {
                self.advance();
                self.for_loop(LoopMode::Simd, start)
            }
            TokenKind::Ident(w) if w == "print" && next_is(self, TokenKind::LParen) => self.print(start),
            TokenKind::Ident(_) => self.assign(start),
            _ => Err(self.unexpected("a statement")),
        }
    }

    fn decl(&mut self, span: Span) -> Result<Stmt> {
        let mutable = self.advance().kind == TokenKind::Var;
        let (name, _) = self.ident("a variable name")?;
        let ty = if self.eat(&TokenKind::Colon) { Some(self.type_name()?) } else { None };
        let init = if self.eat(&TokenKind::Assign) {
            Some(self.expr()?)
        } else if matches!(ty, Some(Type::Tensor(_))) {
            None // zero-initialized tensor
        } else {
            return Err(self.unexpected("`=` (variables must be initialized)"));
        };
        self.expect(TokenKind::Semi, "`;`")?;
        Ok(Stmt::Decl { name, mutable, ty, init, span })
    }

    fn print(&mut self, span: Span) -> Result<Stmt> {
        self.advance(); // `print`
        self.expect(TokenKind::LParen, "`(`")?;
        let args = self.expr_list(TokenKind::RParen)?;
        self.expect(TokenKind::RParen, "`)` or `,`")?;
        self.expect(TokenKind::Semi, "`;`")?;
        Ok(Stmt::Print { args, span })
    }

    fn assign(&mut self, span: Span) -> Result<Stmt> {
        let (name, _) = self.ident("a variable name")?;
        let target = if self.eat(&TokenKind::LBracket) {
            let idx = self.expr_list(TokenKind::RBracket)?;
            self.expect(TokenKind::RBracket, "`]` or `,`")?;
            Place::Index(name, idx)
        } else {
            Place::Var(name)
        };
        let op = match self.peek().kind {
            TokenKind::Assign => None,
            TokenKind::PlusAssign => Some(BinOp::Add),
            TokenKind::MinusAssign => Some(BinOp::Sub),
            TokenKind::StarAssign => Some(BinOp::Mul),
            TokenKind::SlashAssign => Some(BinOp::Div),
            _ => return Err(self.unexpected("an assignment operator")),
        };
        self.advance();
        let value = self.expr()?;
        self.expect(TokenKind::Semi, "`;`")?;
        Ok(Stmt::Assign { target, op, value, span })
    }

    fn for_loop(&mut self, mode: LoopMode, span: Span) -> Result<Stmt> {
        self.expect(TokenKind::For, "`for`")?;
        let (var, _) = self.ident("a loop variable name")?;
        self.expect(TokenKind::In, "`in`")?;
        let start = self.expr()?;
        self.expect(TokenKind::DotDot, "`..` (ranges are written `start..end`)")?;
        let end = self.expr()?;
        let mut reduce = Vec::new();
        if self.at_ident("reduce") && self.peek_kind_at(1) == &TokenKind::LParen {
            self.advance();
            self.advance();
            loop {
                let op_span = self.peek().span;
                let op = match self.advance().kind {
                    TokenKind::Plus => BinOp::Add,
                    TokenKind::Star => BinOp::Mul,
                    _ => return Err(CompileError::new("expected reduction operator `+` or `*`", op_span)),
                };
                self.expect(TokenKind::Colon, "`:` after the reduction operator")?;
                let (name, span) = self.ident("a variable to reduce")?;
                reduce.push(Reduction { op, name, span });
                if !self.eat(&TokenKind::Comma) {
                    break;
                }
            }
            self.expect(TokenKind::RParen, "`)` to close `reduce(...)`")?;
        }
        let body = self.block()?;
        Ok(Stmt::For(Box::new(ForLoop { mode, var, var_ty: None, start, end, reduce, body, span })))
    }

    fn block(&mut self) -> Result<Vec<Stmt>> {
        self.expect(TokenKind::LBrace, "`{`")?;
        let mut stmts = Vec::new();
        while !self.at(&TokenKind::RBrace) {
            if self.at(&TokenKind::Eof) {
                return Err(self.unexpected("`}`"));
            }
            stmts.push(self.stmt()?);
        }
        self.advance();
        Ok(stmts)
    }
}
