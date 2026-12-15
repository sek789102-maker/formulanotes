//! Expressions, lowest precedence first (Rust-like: bitwise binds tighter than comparison):
//! `||` · `&&` · comparisons (non-associative) · `|` · `^` · `&` · `<< >>` · `+ -` ·
//! `* / % @` · `as` · unary `- ! ~ & *` · postfix `.field [index]` · primary.

use super::Parser;
use crate::ast::{BinOp, Expr, ExprKind, IndexArg, UnOp};
use crate::diagnostics::{err, Result};
use crate::token::{Kw, Sym, TokenKind};

const LEVELS: usize = 9;

fn level_op(level: usize, kind: &TokenKind) -> Option<BinOp> {
    let TokenKind::Sym(s) = kind else { return None };
    Some(match (level, s) {
        (0, Sym::OrOr) => BinOp::Or,
        (1, Sym::AndAnd) => BinOp::And,
        (2, Sym::EqEq) => BinOp::Eq,
        (2, Sym::NotEq) => BinOp::Ne,
        (2, Sym::Lt) => BinOp::Lt,
        (2, Sym::LtEq) => BinOp::Le,
        (2, Sym::Gt) => BinOp::Gt,
        (2, Sym::GtEq) => BinOp::Ge,
        (3, Sym::Pipe) => BinOp::BitOr,
        (4, Sym::Caret) => BinOp::BitXor,
        (5, Sym::Amp) => BinOp::BitAnd,
        (6, Sym::Shl) => BinOp::Shl,
        (6, Sym::Shr) => BinOp::Shr,
        (7, Sym::Plus) => BinOp::Add,
        (7, Sym::Minus) => BinOp::Sub,
        (8, Sym::Star) => BinOp::Mul,
        (8, Sym::Slash) => BinOp::Div,
        (8, Sym::Percent) => BinOp::Rem,
        (8, Sym::At) => BinOp::MatMul,
        _ => return None,
    })
}

impl Parser {
    pub fn expr(&mut self) -> Result<Expr> {
        self.binary(0)
    }

    /// Comma separated expressions up to (not including) `close`; may be empty.
    pub(super) fn expr_list(&mut self, close: Sym) -> Result<Vec<Expr>> {
        let mut items = Vec::new();
        while !self.at(close) {
            items.push(self.expr()?);
            if !self.eat(Sym::Comma) {
                break;
            }
        }
        Ok(items)
    }

    fn binary(&mut self, level: usize) -> Result<Expr> {
        if level == LEVELS {
            return self.cast();
        }
        let mut lhs = self.binary(level + 1)?;
        while let Some(op) = level_op(level, &self.peek().kind) {
            let span = self.advance().span;
            let rhs = self.binary(level + 1)?;
            lhs = Expr::new(ExprKind::Binary(op, Box::new(lhs), Box::new(rhs)), span);
            if op.is_comparison() && level_op(level, &self.peek().kind).is_some() {
                return err("comparison operators cannot be chained; use parentheses", self.span());
            }
        }
        Ok(lhs)
    }

    fn cast(&mut self) -> Result<Expr> {
        let mut e = self.unary()?;
        while self.at_kw(Kw::As) {
            let span = self.advance().span;
            let ty = self.type_expr()?;
            e = Expr::new(ExprKind::Cast(Box::new(e), ty), span);
        }
        Ok(e)
    }

    fn unary(&mut self) -> Result<Expr> {
        let op = match self.peek().kind {
            TokenKind::Sym(Sym::Minus) => UnOp::Neg,
            TokenKind::Sym(Sym::Bang) => UnOp::Not,
            TokenKind::Sym(Sym::Tilde) => UnOp::BitNot,
            TokenKind::Sym(Sym::Amp) => UnOp::Addr,
            TokenKind::Sym(Sym::Star) => UnOp::Deref,
            _ => return self.postfix(),
        };
        let span = self.advance().span;
        let operand = self.unary()?;
        Ok(Expr::new(ExprKind::Unary(op, Box::new(operand)), span))
    }

    fn postfix(&mut self) -> Result<Expr> {
        let mut e = self.primary()?;
        loop {
            if self.at(Sym::Dot) {
                let span = self.advance().span;
                let (field, _) = self.ident("a field name after `.`")?;
                e = Expr::new(ExprKind::Field(Box::new(e), field), span);
            } else if self.at(Sym::LBracket) {
                let span = self.advance().span;
                let args = self.index_args()?;
                e = Expr::new(ExprKind::Index(Box::new(e), args), span);
            } else {
                return Ok(e);
            }
        }
    }

    fn index_args(&mut self) -> Result<Vec<IndexArg>> {
        let saved = std::mem::replace(&mut self.no_struct_lit, false);
        let mut args = Vec::new();
        loop {
            let ends = |p: &Parser| p.at(Sym::Comma) || p.at(Sym::RBracket);
            let arg = if self.eat(Sym::Colon) {
                IndexArg::Full
            } else if self.eat(Sym::DotDot) {
                IndexArg::Range(None, if ends(self) { None } else { Some(self.expr()?) })
            } else {
                let first = self.expr()?;
                if self.eat(Sym::DotDot) {
                    IndexArg::Range(Some(first), if ends(self) { None } else { Some(self.expr()?) })
                } else {
                    IndexArg::At(first)
                }
            };
            args.push(arg);
            if !self.eat(Sym::Comma) {
                break;
            }
        }
        self.no_struct_lit = saved;
        self.expect(Sym::RBracket, "`]` or `,`")?;
        Ok(args)
    }

    fn primary(&mut self) -> Result<Expr> {
        let tok = self.peek().clone();
        let span = tok.span;
        let kind = match tok.kind {
            TokenKind::Int(v) => ExprKind::Int(v),
            TokenKind::Float(v) => ExprKind::Float(v),
            TokenKind::Str(s) => ExprKind::Str(s),
            TokenKind::Kw(Kw::True) => ExprKind::Bool(true),
            TokenKind::Kw(Kw::False) => ExprKind::Bool(false),
            TokenKind::Ident(name) => {
                self.advance();
                if self.at(Sym::LParen) {
                    self.advance();
                    let saved = std::mem::replace(&mut self.no_struct_lit, false);
                    let args = self.expr_list(Sym::RParen);
                    self.no_struct_lit = saved;
                    let args = args?;
                    self.expect(Sym::RParen, "`)` or `,`")?;
                    return Ok(Expr::new(ExprKind::Call(name, args), span));
                }
                let struct_lit = !self.no_struct_lit
                    && self.at(Sym::LBrace)
                    && (self.sym_at(1, Sym::RBrace)
                        || (matches!(self.kind_at(1), TokenKind::Ident(_)) && self.sym_at(2, Sym::Colon)));
                if struct_lit {
                    return self.struct_lit(name, span);
                }
                return Ok(Expr::new(ExprKind::Var(name), span));
            }
            TokenKind::Sym(Sym::LBracket) => {
                self.advance();
                let items = self.expr_list(Sym::RBracket)?;
                self.expect(Sym::RBracket, "`]` or `,`")?;
                return Ok(Expr::new(ExprKind::ArrayLit(items), span));
            }
            TokenKind::Sym(Sym::LParen) => {
                self.advance();
                let saved = std::mem::replace(&mut self.no_struct_lit, false);
                let inner = self.expr();
                self.no_struct_lit = saved;
                let inner = inner?;
                self.expect(Sym::RParen, "`)`")?;
                return Ok(inner);
            }
            _ => return Err(self.unexpected("an expression")),
        };
        self.advance();
        Ok(Expr::new(kind, span))
    }

    fn struct_lit(&mut self, name: String, span: crate::token::Span) -> Result<Expr> {
        self.expect(Sym::LBrace, "`{`")?;
        let mut fields = Vec::new();
        while !self.at(Sym::RBrace) {
            let (field, _) = self.ident("a field name")?;
            self.expect(Sym::Colon, "`:`")?;
            fields.push((field, self.expr()?));
            if !self.eat(Sym::Comma) {
                break;
            }
        }
        self.expect(Sym::RBrace, "`}` or `,`")?;
        Ok(Expr::new(ExprKind::StructLit(name, fields), span))
    }
}
