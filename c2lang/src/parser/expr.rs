//! Expression parsing: precedence climbing for binary operators.
//!
//! ```text
//! expr     := or
//! or       := and ("||" and)*
//! and      := cmp ("&&" cmp)*
//! cmp      := add (("=="|"!="|"<"|"<="|">"|">=") add)?
//! add      := mul (("+"|"-") mul)*
//! mul      := cast (("*"|"/"|"%") cast)*
//! cast     := unary ("as" type)*
//! unary    := ("-"|"!") unary | primary
//! primary  := INT | FLOAT | STRING | "true" | "false"
//!           | IDENT | IDENT "[" exprs "]" | IDENT "(" exprs? ")"
//!           | "[" exprs "]" | "(" expr ")"
//! ```

use super::Parser;
use crate::ast::{BinOp, Expr, ExprKind, UnOp};
use crate::diagnostics::{CompileError, Result};
use crate::token::TokenKind;

const MAX_LEVEL: usize = 5;

/// Precedence table, lowest first. Comparison operators are non-associative.
fn level_op(level: usize, kind: &TokenKind) -> Option<BinOp> {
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

impl Parser {
    pub fn expr(&mut self) -> Result<Expr> {
        self.binary_level(0)
    }

    /// Comma separated expressions up to (not including) `close`; may be empty.
    pub(super) fn expr_list(&mut self, close: TokenKind) -> Result<Vec<Expr>> {
        let mut items = Vec::new();
        if self.at(&close) {
            return Ok(items);
        }
        loop {
            items.push(self.expr()?);
            if !self.eat(&TokenKind::Comma) {
                return Ok(items);
            }
        }
    }

    fn binary_level(&mut self, level: usize) -> Result<Expr> {
        if level == MAX_LEVEL {
            return self.cast();
        }
        let mut lhs = self.binary_level(level + 1)?;
        while let Some(op) = level_op(level, &self.peek().kind) {
            let span = self.advance().span;
            let rhs = self.binary_level(level + 1)?;
            lhs = Expr::new(ExprKind::Binary(op, Box::new(lhs), Box::new(rhs)), span);
            if op.is_comparison() && level_op(level, &self.peek().kind).is_some() {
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
            TokenKind::Ident(name) => {
                self.advance();
                let kind = if self.eat(&TokenKind::LBracket) {
                    let idx = self.expr_list(TokenKind::RBracket)?;
                    self.expect(TokenKind::RBracket, "`]` or `,`")?;
                    ExprKind::Index(name, idx)
                } else if self.eat(&TokenKind::LParen) {
                    let args = self.expr_list(TokenKind::RParen)?;
                    self.expect(TokenKind::RParen, "`)` or `,`")?;
                    ExprKind::Call(name, args)
                } else {
                    ExprKind::Var(name)
                };
                return Ok(Expr::new(kind, tok.span));
            }
            TokenKind::LBracket => {
                self.advance();
                let items = self.expr_list(TokenKind::RBracket)?;
                self.expect(TokenKind::RBracket, "`]` or `,`")?;
                return Ok(Expr::new(ExprKind::ArrayLit(items), tok.span));
            }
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
