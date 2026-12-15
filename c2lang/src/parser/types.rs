//! Type expressions:
//! `NAME | *[volatile] T | &[mut] T | tensor<T, [d, ...]> | vec<T, N> | atomic<T> | device<T>`
//! where a dimension `d` is an integer, a `const` name or `?`.

use super::Parser;
use crate::ast::{DimExpr, TypeExpr};
use crate::diagnostics::Result;
use crate::token::{Sym, TokenKind};

impl Parser {
    pub(super) fn type_expr(&mut self) -> Result<TypeExpr> {
        if self.eat(Sym::Star) {
            let volatile = self.at_ident("volatile");
            if volatile {
                self.advance();
            }
            let pointee = Box::new(self.type_expr()?);
            return Ok(TypeExpr::Ptr { pointee, volatile });
        }
        if self.eat(Sym::Amp) {
            let mutable = self.at_ident("mut");
            if mutable {
                self.advance();
            }
            return Ok(TypeExpr::Ref { inner: Box::new(self.type_expr()?), mutable });
        }
        let (name, span) = self.ident("a type")?;
        if !self.at(Sym::Lt) {
            return Ok(TypeExpr::Named(name, span));
        }
        let generic = matches!(name.as_str(), "tensor" | "vec" | "atomic" | "device");
        if !generic {
            return Err(self.unexpected("a type (only tensor/vec/atomic/device take `<...>`)"));
        }
        self.advance(); // `<`
        let elem = Box::new(self.type_expr()?);
        let ty = match name.as_str() {
            "tensor" => {
                self.expect(Sym::Comma, "`,` after the tensor element type")?;
                self.expect(Sym::LBracket, "`[` to start the tensor shape")?;
                let mut dims = vec![self.dim()?];
                while self.eat(Sym::Comma) {
                    dims.push(self.dim()?);
                }
                self.expect(Sym::RBracket, "`]` or `,`")?;
                TypeExpr::Tensor { elem, dims, span }
            }
            "vec" => {
                self.expect(Sym::Comma, "`,` and a lane count")?;
                TypeExpr::Vec { elem, lanes: self.dim()? }
            }
            "atomic" => TypeExpr::Atomic(elem),
            _ => TypeExpr::Device(elem),
        };
        self.close_angle()?;
        Ok(ty)
    }

    fn dim(&mut self) -> Result<DimExpr> {
        match self.peek().kind.clone() {
            TokenKind::Int(n) => {
                self.advance();
                Ok(DimExpr::Lit(n))
            }
            TokenKind::Ident(name) => {
                let span = self.advance().span;
                Ok(DimExpr::Name(name, span))
            }
            TokenKind::Sym(Sym::Question) => {
                self.advance();
                Ok(DimExpr::Dyn)
            }
            _ => Err(self.unexpected("a dimension (integer, constant name or `?`)")),
        }
    }

    /// Consumes one `>`, splitting `>>`, `>=` and `>>=` the way C++ does for templates.
    fn close_angle(&mut self) -> Result<()> {
        let rest = match self.peek().kind {
            TokenKind::Sym(Sym::Gt) => None,
            TokenKind::Sym(Sym::Shr) => Some(Sym::Gt),
            TokenKind::Sym(Sym::GtEq) => Some(Sym::Assign),
            TokenKind::Sym(Sym::ShrEq) => Some(Sym::GtEq),
            _ => return Err(self.unexpected("`>`")),
        };
        match rest {
            None => {
                self.advance();
            }
            Some(sym) => {
                self.tokens[self.pos].kind = TokenKind::Sym(sym);
                self.tokens[self.pos].span.col += 1;
            }
        }
        Ok(())
    }
}
