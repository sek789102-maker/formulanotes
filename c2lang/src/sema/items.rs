//! Top-level items: struct layouts, constants, function signatures and bodies.

use super::{call, ConstVal, FnCtx, FnSig, Sema, StructInfo};
use crate::ast::{BinOp, Expr, ExprKind, FnDecl, Program, Stmt, UnOp};
use crate::diagnostics::{err, Result};
use crate::types::{Kind, Type};
use std::collections::HashSet;

impl Sema {
    pub(super) fn check(&mut self, p: &mut Program) -> Result<()> {
        // Structs: register names first so fields may refer to any struct.
        for s in &p.structs {
            if self.structs.contains_key(&s.name) || Type::from_name(&s.name).is_some() {
                return err(format!("struct `{}` is already defined", s.name), s.span);
            }
            self.structs.insert(s.name.clone(), StructInfo { fields: Vec::new() });
        }
        for s in &mut p.structs {
            let mut seen = HashSet::new();
            let mut fields = Vec::new();
            for f in &mut s.fields {
                if !seen.insert(f.name.clone()) {
                    return err(format!("duplicate field `{}`", f.name), f.span);
                }
                let ty = self.resolve(&f.ty, false)?;
                if ty.as_tensor().is_some_and(|(_, _, st)| st != crate::types::Storage::Inline && !self.is_move_only(ty)) {
                    return err("struct fields cannot be views", f.span);
                }
                f.resolved = Some(ty);
                fields.push((f.name.clone(), ty));
            }
            self.structs.insert(s.name.clone(), StructInfo { fields });
        }
        for s in &p.structs {
            self.check_struct_cycle(&s.name, &mut Vec::new(), s.span)?;
        }

        for c in &mut p.consts {
            self.scopes = vec![Default::default()];
            let declared = c.ty.as_ref().map(|t| self.resolve(t, false)).transpose()?;
            let ty = self.expr(&mut c.value, declared)?;
            if let Some(d) = declared {
                super::expr::expect_type(d, ty, c.value.span)?;
            }
            let Some(val) = self.const_eval(&c.value) else {
                return err("constant initializer must be a compile-time constant", c.value.span);
            };
            if self.consts.contains_key(&c.name) || call::is_reserved(&c.name) {
                return err(format!("`{}` is already declared", c.name), c.span);
            }
            c.resolved = Some(ty);
            self.consts.insert(c.name.clone(), (ty, val));
        }

        for e in &mut p.externs {
            self.scopes = vec![Default::default()];
            let mut params = Vec::new();
            for prm in &mut e.params {
                let t = self.resolve(&prm.ty, false)?;
                if !(t.is_value_scalar() || t == Type::STR) {
                    return err(format!("extern parameters must be numbers, bools or pointers, not `{t}`"), prm.span);
                }
                prm.resolved = Some(t);
                params.push(t);
            }
            let ret = e.ret.as_ref().map(|t| self.resolve(t, false)).transpose()?.unwrap_or(Type::VOID);
            if ret != Type::VOID && !ret.is_value_scalar() {
                return err(format!("extern functions must return a number, bool or pointer, not `{ret}`"), e.span);
            }
            e.ret_resolved = Some(ret);
            self.add_fn(&e.name, FnSig { params, ret, kernel: false, is_extern: true }, e.span)?;
        }
        for f in &mut p.fns {
            let sig = self.fn_signature(f)?;
            self.add_fn(&f.name, sig, f.span)?;
        }
        for f in &mut p.fns {
            self.fn_body(f)?;
        }

        // The main program: top-level statements of the main file.
        self.cur_fn = None;
        self.scopes = vec![Default::default()];
        self.block(&mut p.main)
    }

    fn check_struct_cycle(&self, name: &str, path: &mut Vec<String>, span: crate::token::Span) -> Result<()> {
        if path.iter().any(|p| p == name) {
            return err(format!("struct `{name}` contains itself by value (use a pointer)"), span);
        }
        path.push(name.to_string());
        for (_, t) in &self.structs[name].fields {
            if let Kind::Struct(inner) = t.kind() {
                self.check_struct_cycle(&inner, path, span)?;
            }
        }
        path.pop();
        Ok(())
    }

    fn add_fn(&mut self, name: &str, sig: FnSig, span: crate::token::Span) -> Result<()> {
        if call::is_reserved(name) || Type::from_name(name).is_some() {
            return err(format!("`{name}` is a builtin and cannot be redefined"), span);
        }
        if self.fns.insert(name.to_string(), sig).is_some() {
            return err(format!("function `{name}` is already defined"), span);
        }
        Ok(())
    }

    fn fn_signature(&mut self, f: &mut FnDecl) -> Result<FnSig> {
        let mut params = Vec::new();
        for p in &mut f.params {
            let t = self.resolve(&p.ty, !f.kernel)?;
            if f.kernel && !(t.is_value_scalar() || t.as_device().is_some()) {
                return err(format!("kernel parameters must be numbers, pointers or device buffers, not `{t}`"), p.span);
            }
            if self.is_pinned(t) {
                return err("atomics must be passed by reference (`&atomic<T>`)", p.span);
            }
            p.resolved = Some(t);
            params.push(t);
        }
        let ret = f.ret.as_ref().map(|t| self.resolve(t, false)).transpose()?.unwrap_or(Type::VOID);
        if f.kernel && ret != Type::VOID {
            return err("kernels cannot return a value", f.span);
        }
        if ret.as_tensor().is_some_and(|(_, _, st)| st == crate::types::Storage::View) || self.is_pinned(ret) {
            return err(format!("functions cannot return `{ret}`"), f.span);
        }
        f.ret_resolved = Some(ret);
        Ok(FnSig { params, ret, kernel: f.kernel, is_extern: false })
    }

    fn fn_body(&mut self, f: &mut FnDecl) -> Result<()> {
        let ret = f.ret_resolved.unwrap();
        self.cur_fn = Some(FnCtx { ret, kernel: f.kernel });
        self.scopes = vec![Default::default()];
        self.loops.clear();
        self.regions.clear();
        for p in &f.params {
            let t = p.resolved.unwrap();
            match t.as_ref() {
                Some((inner, mutable)) => self.declare(&p.name, inner, mutable, true, p.span)?,
                None => self.declare(&p.name, t, false, false, p.span)?,
            }
        }
        self.block(&mut f.body)?;
        if ret != Type::VOID && !returns(&f.body) {
            return err(format!("function `{}` may end without returning a `{ret}`", f.name), f.span);
        }
        self.cur_fn = None;
        Ok(())
    }

    /// Evaluates a constant expression (literals, consts, arithmetic, casts).
    pub(super) fn const_eval(&self, e: &Expr) -> Option<ConstVal> {
        use ConstVal::*;
        Some(match &e.kind {
            ExprKind::Int(v) if e.ty?.is_float() => Float(*v as f64),
            ExprKind::Int(v) => Int(*v as i128),
            ExprKind::Float(v) => Float(*v),
            ExprKind::Bool(b) => Bool(*b),
            ExprKind::Var(n) => self.consts.get(n)?.1,
            ExprKind::Cast(inner, _) => match (self.const_eval(inner)?, e.ty?) {
                (Int(v), t) if t.is_float() => Float(v as f64),
                (Float(v), t) if t.is_int() => Int(v as i128),
                (v, _) => v,
            },
            ExprKind::Unary(UnOp::Neg, inner) => match self.const_eval(inner)? {
                Int(v) => Int(-v),
                Float(v) => Float(-v),
                Bool(_) => return None,
            },
            ExprKind::Binary(op, l, r) => match (self.const_eval(l)?, self.const_eval(r)?) {
                (Int(a), Int(b)) => Int(match op {
                    BinOp::Add => a + b,
                    BinOp::Sub => a - b,
                    BinOp::Mul => a.checked_mul(b)?,
                    BinOp::Div if b != 0 => a / b,
                    BinOp::Rem if b != 0 => a % b,
                    BinOp::Shl if (0..64).contains(&b) => a << b,
                    BinOp::Shr if (0..64).contains(&b) => a >> b,
                    BinOp::BitAnd => a & b,
                    BinOp::BitOr => a | b,
                    BinOp::BitXor => a ^ b,
                    _ => return None,
                }),
                (Float(a), Float(b)) => Float(match op {
                    BinOp::Add => a + b,
                    BinOp::Sub => a - b,
                    BinOp::Mul => a * b,
                    BinOp::Div => a / b,
                    _ => return None,
                }),
                _ => return None,
            },
            _ => return None,
        })
    }
}

/// True if executing `stmts` always ends in `return`.
pub fn returns(stmts: &[Stmt]) -> bool {
    match stmts.last() {
        Some(Stmt::Return(..)) => true,
        Some(Stmt::Block(b, _)) => returns(b),
        Some(Stmt::If { then, els: Some(els), .. }) => returns(then) && returns(els),
        Some(Stmt::While { cond, body, .. }) => {
            matches!(cond.kind, ExprKind::Bool(true)) && !contains_break(body)
        }
        _ => false,
    }
}

fn contains_break(stmts: &[Stmt]) -> bool {
    stmts.iter().any(|s| match s {
        Stmt::Break(_) => true,
        Stmt::If { then, els, .. } => contains_break(then) || els.as_deref().is_some_and(contains_break),
        Stmt::Block(b, _) => contains_break(b),
        _ => false,
    })
}
