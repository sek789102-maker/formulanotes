//! Statements and blocks.

use super::Parser;
use crate::ast::{BinOp, ForLoop, LoopMode, Reduction, Stmt};
use crate::diagnostics::{err, Result};
use crate::token::{Kw, Span, Sym, TokenKind};

impl Parser {
    pub(super) fn block(&mut self) -> Result<Vec<Stmt>> {
        self.expect(Sym::LBrace, "`{`")?;
        let mut stmts = Vec::new();
        while !self.at(Sym::RBrace) {
            if self.peek().kind == TokenKind::Eof {
                return Err(self.unexpected("`}`"));
            }
            stmts.push(self.stmt()?);
        }
        self.advance();
        Ok(stmts)
    }

    /// Parses an expression in a header position (`if x {`), where `Name {` is a block.
    fn header_expr(&mut self) -> Result<crate::ast::Expr> {
        let saved = std::mem::replace(&mut self.no_struct_lit, true);
        let e = self.expr();
        self.no_struct_lit = saved;
        e
    }

    pub(super) fn stmt(&mut self) -> Result<Stmt> {
        let start = self.span();
        let next_is_for = self.kind_at(1) == &TokenKind::Kw(Kw::For);
        match self.peek().kind.clone() {
            TokenKind::Kw(Kw::Let) | TokenKind::Kw(Kw::Var) => self.decl(start),
            TokenKind::Kw(Kw::If) => self.if_stmt(start),
            TokenKind::Kw(Kw::While) => {
                self.advance();
                let cond = self.header_expr()?;
                let body = self.block()?;
                Ok(Stmt::While { cond, body, span: start })
            }
            TokenKind::Kw(Kw::For) => self.for_loop(LoopMode::Seq, start),
            TokenKind::Ident(w) if w == "parallel" && next_is_for => {
                self.advance();
                self.for_loop(LoopMode::Parallel, start)
            }
            TokenKind::Ident(w) if w == "simd" && next_is_for => {
                self.advance();
                self.for_loop(LoopMode::Simd, start)
            }
            TokenKind::Kw(Kw::Break) => {
                self.advance();
                self.expect(Sym::Semi, "`;`")?;
                Ok(Stmt::Break(start))
            }
            TokenKind::Kw(Kw::Continue) => {
                self.advance();
                self.expect(Sym::Semi, "`;`")?;
                Ok(Stmt::Continue(start))
            }
            TokenKind::Kw(Kw::Return) => {
                self.advance();
                let value = if self.at(Sym::Semi) { None } else { Some(self.expr()?) };
                self.expect(Sym::Semi, "`;`")?;
                Ok(Stmt::Return(value, start))
            }
            TokenKind::Sym(Sym::LBrace) => Ok(Stmt::Block(self.block()?, start)),
            TokenKind::Ident(w) if w == "print" && self.sym_at(1, Sym::LParen) => {
                self.advance();
                self.expect(Sym::LParen, "`(`")?;
                let args = self.expr_list(Sym::RParen)?;
                self.expect(Sym::RParen, "`)` or `,`")?;
                self.expect(Sym::Semi, "`;`")?;
                Ok(Stmt::Print { args, span: start })
            }
            TokenKind::Ident(w)
                if w == "launch"
                    && matches!(self.kind_at(1), TokenKind::Ident(_))
                    && self.sym_at(2, Sym::LBracket) =>
            {
                self.launch(start)
            }
            TokenKind::Kw(Kw::Fn) | TokenKind::Kw(Kw::Struct) | TokenKind::Kw(Kw::Import) => {
                err("functions, structs and imports must be declared at top level", start)
            }
            _ => self.expr_stmt(start),
        }
    }

    fn decl(&mut self, span: Span) -> Result<Stmt> {
        let mutable = self.advance().kind == TokenKind::Kw(Kw::Var);
        let (name, _) = self.ident("a variable name")?;
        let ty = if self.eat(Sym::Colon) { Some(self.type_expr()?) } else { None };
        let init = if self.eat(Sym::Assign) { Some(self.expr()?) } else { None };
        self.expect(Sym::Semi, "`;`")?;
        Ok(Stmt::Decl { name, mutable, ty, resolved: None, init, span })
    }

    fn if_stmt(&mut self, span: Span) -> Result<Stmt> {
        self.advance(); // `if`
        let cond = self.header_expr()?;
        let then = self.block()?;
        let els = if self.eat_kw(Kw::Else) {
            if self.at_kw(Kw::If) {
                let s = self.span();
                Some(vec![self.if_stmt(s)?])
            } else {
                Some(self.block()?)
            }
        } else {
            None
        };
        Ok(Stmt::If { cond, then, els, span })
    }

    fn for_loop(&mut self, mode: LoopMode, span: Span) -> Result<Stmt> {
        self.expect_kw(Kw::For, "`for`")?;
        let (var, _) = self.ident("a loop variable name")?;
        self.expect_kw(Kw::In, "`in`")?;
        let start = self.header_expr()?;
        self.expect(Sym::DotDot, "`..` (ranges are written `start..end`)")?;
        let end = self.header_expr()?;
        let mut reduce = Vec::new();
        if self.at_ident("reduce") && self.sym_at(1, Sym::LParen) {
            self.advance();
            self.advance();
            loop {
                let op_span = self.span();
                let op = match self.advance().kind {
                    TokenKind::Sym(Sym::Plus) => BinOp::Add,
                    TokenKind::Sym(Sym::Star) => BinOp::Mul,
                    _ => return err("expected reduction operator `+` or `*`", op_span),
                };
                self.expect(Sym::Colon, "`:` after the reduction operator")?;
                let (name, span) = self.ident("a variable to reduce")?;
                reduce.push(Reduction { op, name, span });
                if !self.eat(Sym::Comma) {
                    break;
                }
            }
            self.expect(Sym::RParen, "`)` to close `reduce(...)`")?;
        }
        let body = self.block()?;
        Ok(Stmt::For(Box::new(ForLoop { mode, var, var_ty: None, start, end, reduce, body, span })))
    }

    fn launch(&mut self, span: Span) -> Result<Stmt> {
        self.advance(); // `launch`
        let (kernel, _) = self.ident("a kernel name")?;
        self.expect(Sym::LBracket, "`[`")?;
        let grid = self.expr()?;
        self.expect(Sym::Comma, "`,` between grid and block size")?;
        let block = self.expr()?;
        self.expect(Sym::RBracket, "`]`")?;
        self.expect(Sym::LParen, "`(`")?;
        let args = self.expr_list(Sym::RParen)?;
        self.expect(Sym::RParen, "`)` or `,`")?;
        self.expect(Sym::Semi, "`;`")?;
        Ok(Stmt::Launch { kernel, grid, block, args, span })
    }

    fn expr_stmt(&mut self, span: Span) -> Result<Stmt> {
        let target = self.expr()?;
        let op = match self.peek().kind {
            TokenKind::Sym(Sym::Assign) => Some(None),
            TokenKind::Sym(Sym::PlusEq) => Some(Some(BinOp::Add)),
            TokenKind::Sym(Sym::MinusEq) => Some(Some(BinOp::Sub)),
            TokenKind::Sym(Sym::StarEq) => Some(Some(BinOp::Mul)),
            TokenKind::Sym(Sym::SlashEq) => Some(Some(BinOp::Div)),
            TokenKind::Sym(Sym::PercentEq) => Some(Some(BinOp::Rem)),
            TokenKind::Sym(Sym::AmpEq) => Some(Some(BinOp::BitAnd)),
            TokenKind::Sym(Sym::PipeEq) => Some(Some(BinOp::BitOr)),
            TokenKind::Sym(Sym::CaretEq) => Some(Some(BinOp::BitXor)),
            TokenKind::Sym(Sym::ShlEq) => Some(Some(BinOp::Shl)),
            TokenKind::Sym(Sym::ShrEq) => Some(Some(BinOp::Shr)),
            _ => None,
        };
        let stmt = match op {
            Some(op) => {
                self.advance();
                let value = self.expr()?;
                Stmt::Assign { target, op, value, span }
            }
            None => Stmt::Expr(target),
        };
        self.expect(Sym::Semi, "`;`")?;
        Ok(stmt)
    }
}
