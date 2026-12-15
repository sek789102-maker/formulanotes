//! Recursive-descent parser with precedence climbing for binary operators.
//!
//! Grammar (v0.1):
//! ```text
//! program  := stmt*
//! stmt     := ("let" | "var") IDENT (":" TYPE)? "=" expr ";"
//!           | "print" "(" (expr ("," expr)*)? ")" ";"
//!           | IDENT ("=" | "+=" | "-=" | "*=" | "/=") expr ";"
//! expr     := or
//! or       := and ("||" and)*
//! and      := cmp ("&&" cmp)*
//! cmp      := add (("=="|"!="|"<"|"<="|">"|">=") add)?
//! add      := mul (("+"|"-") mul)*
//! mul      := cast (("*"|"/"|"%") cast)*
//! cast     := unary ("as" TYPE)*
//! unary    := ("-"|"!") unary | primary
//! primary  := INT | FLOAT | STRING | "true" | "false" | IDENT | "(" expr ")"
//! ```

use crate::ast::{BinOp, Expr, ExprKind, Program, Stmt, Type, UnOp};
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

    fn type_name(&mut self) -> Result<Type> {
        let (name, span) = self.ident("a type name")?;
        Type::from_name(&name).ok_or_else(|| CompileError::new(format!("unknown type `{name}`"), span))
    }

    // ---- statements ----------------------------------------------------

    fn stmt(&mut self) -> Result<Stmt> {
        let start = self.peek().span;
        match self.peek().kind.clone() {
            TokenKind::Let | TokenKind::Var => self.decl(start),
            TokenKind::Ident(name) if name == "print" && self.peek_kind_at(1) == &TokenKind::LParen => {
                self.print(start)
            }
            TokenKind::Ident(_) => self.assign(start),
            _ => Err(self.unexpected("a statement")),
        }
    }

    fn decl(&mut self, span: Span) -> Result<Stmt> {
        let mutable = self.advance().kind == TokenKind::Var;
        let (name, _) = self.ident("a variable name")?;
        let ty = if self.eat(&TokenKind::Colon) { Some(self.type_name()?) } else { None };
        self.expect(TokenKind::Assign, "`=` (variables must be initialized)")?;
        let init = self.expr()?;
        self.expect(TokenKind::Semi, "`;`")?;
        Ok(Stmt::Decl { name, mutable, ty, init, span })
    }

    fn print(&mut self, span: Span) -> Result<Stmt> {
        self.advance(); // `print`
        self.expect(TokenKind::LParen, "`(`")?;
        let mut args = Vec::new();
        if !self.at(&TokenKind::RParen) {
            loop {
                args.push(self.expr()?);
                if !self.eat(&TokenKind::Comma) {
                    break;
                }
            }
        }
        self.expect(TokenKind::RParen, "`)` or `,`")?;
        self.expect(TokenKind::Semi, "`;`")?;
        Ok(Stmt::Print { args, span })
    }

    fn assign(&mut self, span: Span) -> Result<Stmt> {
        let (name, _) = self.ident("a variable name")?;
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
        Ok(Stmt::Assign { name, op, value, span })
    }

    // ---- expressions ---------------------------------------------------

    pub fn expr(&mut self) -> Result<Expr> {
        self.binary_level(0)
    }

    /// Precedence table, lowest first. Comparison operators are non-associative.
    fn level_ops(level: usize, kind: &TokenKind) -> Option<BinOp> {
        match (level, kind) {
            (0, TokenKind::OrOr) => Some(BinOp::Or),
            (1, TokenKind::AndAnd) => Some(BinOp::And),
            (2, TokenKind::EqEq) => Some(BinOp::Eq),
            (2, TokenKind::NotEq) => Some(BinOp::Ne),
            (2, TokenKind::Lt) => Some(BinOp::Lt),
            (2, TokenKind::LtEq) => Some(BinOp::Le),
            (2, TokenKind::Gt) => Some(BinOp::Gt),
            (2, TokenKind::GtEq) => Some(BinOp::Ge),
            (3, TokenKind::Plus) => Some(BinOp::Add),
            (3, TokenKind::Minus) => Some(BinOp::Sub),
            (4, TokenKind::Star) => Some(BinOp::Mul),
            (4, TokenKind::Slash) => Some(BinOp::Div),
            (4, TokenKind::Percent) => Some(BinOp::Rem),
            _ => None,
        }
    }

    const MAX_LEVEL: usize = 5;

    fn binary_level(&mut self, level: usize) -> Result<Expr> {
        if level == Self::MAX_LEVEL {
            return self.cast();
        }
        let mut lhs = self.binary_level(level + 1)?;
        while let Some(op) = Self::level_ops(level, &self.peek().kind) {
            let span = self.advance().span;
            let rhs = self.binary_level(level + 1)?;
            lhs = Expr::new(ExprKind::Binary(op, Box::new(lhs), Box::new(rhs)), span);
            if op.is_comparison() && Self::level_ops(level, &self.peek().kind).is_some() {
                return Err(CompileError::new(
                    "comparison operators cannot be chained; use parentheses",
                    self.peek().span,
                ));
            }
        }
        Ok(lhs)
    }

    fn cast(&mut self) -> Result<Expr> {
        let mut expr = self.unary()?;
        while self.at(&TokenKind::As) {
            let span = self.advance().span;
            let ty = self.type_name()?;
            expr = Expr::new(ExprKind::Cast(Box::new(expr), ty), span);
        }
        Ok(expr)
    }

    fn unary(&mut self) -> Result<Expr> {
        let op = match self.peek().kind {
            TokenKind::Minus => UnOp::Neg,
            TokenKind::Bang => UnOp::Not,
            _ => return self.primary(),
        };
        let span = self.advance().span;
        let operand = self.unary()?;
        Ok(Expr::new(ExprKind::Unary(op, Box::new(operand)), span))
    }

    fn primary(&mut self) -> Result<Expr> {
        let tok = self.peek().clone();
        let kind = match tok.kind {
            TokenKind::Int(v) => ExprKind::Int(v),
            TokenKind::Float(v) => ExprKind::Float(v),
            TokenKind::Str(s) => ExprKind::Str(s),
            TokenKind::True => ExprKind::Bool(true),
            TokenKind::False => ExprKind::Bool(false),
            TokenKind::Ident(name) => ExprKind::Var(name),
            TokenKind::LParen => {
                self.advance();
                let inner = self.expr()?;
                self.expect(TokenKind::RParen, "`)`")?;
                return Ok(inner);
            }
            _ => return Err(self.unexpected("an expression")),
        };
        self.advance();
        Ok(Expr::new(kind, tok.span))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lexer::Lexer;

    fn parse(src: &str) -> Result<Program> {
        Parser::new(Lexer::new(src).tokenize()?).parse_program()
    }

    #[test]
    fn respects_precedence() {
        let prog = parse("let x = 1 + 2 * 3;").unwrap();
        let Stmt::Decl { init, .. } = &prog.stmts[0] else { panic!() };
        let ExprKind::Binary(BinOp::Add, _, rhs) = &init.kind else { panic!("{init:?}") };
        assert!(matches!(rhs.kind, ExprKind::Binary(BinOp::Mul, _, _)));
    }

    #[test]
    fn parses_print_and_assign() {
        let prog = parse("var a = 1; a += 2; print(\"a\", a);").unwrap();
        assert_eq!(prog.stmts.len(), 3);
        assert!(matches!(prog.stmts[2], Stmt::Print { ref args, .. } if args.len() == 2));
    }

    #[test]
    fn rejects_missing_semicolon() {
        let err = parse("let x = 1\nprint(x);").unwrap_err();
        assert!(err.message.contains("expected `;`"), "{}", err.message);
    }

    #[test]
    fn rejects_chained_comparison() {
        assert!(parse("let b = 1 < 2 < 3;").is_err());
    }
}
