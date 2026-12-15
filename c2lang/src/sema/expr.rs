//! Expression typing: literals, operators, casts, struct literals. Places go through
//! `place.rs`, calls through `call.rs`, tensor algebra through `tensor.rs`.

use super::Sema;
use crate::ast::{BinOp, Expr, ExprKind, UnOp};
use crate::diagnostics::{err, Result};
use crate::token::Span;
use crate::types::Type;
use std::collections::HashSet;

impl Sema {
    /// Type-checks `e`, preferring `expected` for untyped literals, and records the type.
    pub(crate) fn expr(&mut self, e: &mut Expr, expected: Option<Type>) -> Result<Type> {
        let ty = self.expr_inner(e, expected)?;
        e.ty = Some(ty);
        Ok(ty)
    }

    fn expr_inner(&mut self, e: &mut Expr, expected: Option<Type>) -> Result<Type> {
        let span = e.span;
        match &mut e.kind {
            ExprKind::Int(v) => int_literal(*v, false, expected, span),
            ExprKind::Float(_) => Ok(expected.filter(|t| t.is_float()).unwrap_or(Type::F64)),
            ExprKind::Bool(_) => Ok(Type::BOOL),
            ExprKind::Str(_) => Ok(Type::STR),
            ExprKind::Var(_) | ExprKind::Field(..) | ExprKind::Index(..) | ExprKind::Unary(UnOp::Deref, _) => {
                self.place(e, false)
            }
            ExprKind::Unary(UnOp::Neg, inner) => {
                let ty = if let ExprKind::Int(v) = inner.kind {
                    let ty = int_literal(v, true, expected, inner.span)?;
                    inner.ty = Some(ty);
                    ty
                } else {
                    self.expr(inner, expected)?
                };
                if ty.is_tensor() || ty.as_vec().is_some() {
                    return Ok(ty);
                }
                if !ty.is_numeric() || (ty.is_int() && !ty.is_signed()) {
                    return err(format!("cannot negate a value of type `{ty}`"), span);
                }
                Ok(ty)
            }
            ExprKind::Unary(UnOp::Not, inner) => {
                let t = self.expr(inner, Some(Type::BOOL))?;
                expect_type(Type::BOOL, t, inner.span)?;
                Ok(Type::BOOL)
            }
            ExprKind::Unary(UnOp::BitNot, inner) => {
                let t = self.expr(inner, expected)?;
                if !t.is_int() {
                    return err(format!("`~` needs an integer, found `{t}`"), span);
                }
                Ok(t)
            }
            ExprKind::Unary(UnOp::Addr, inner) => {
                if self.in_kernel() {
                    return err("taking addresses is not supported inside kernels", span);
                }
                let t = self.place_access(inner, super::place::Access::WriteElem)?;
                if t.is_tensor() || self.is_move_only(t) {
                    return err(format!("cannot take the address of a `{t}` value"), span);
                }
                Ok(Type::ptr(t, false))
            }
            ExprKind::Binary(op, lhs, rhs) => {
                let op = *op;
                self.binary(op, lhs, rhs, expected, span)
            }
            ExprKind::Cast(inner, target) => {
                let target = target.clone();
                self.cast(inner, &target, span)
            }
            ExprKind::Call(name, args) => {
                let name = name.clone();
                self.call(&name, args, expected, span)
            }
            ExprKind::StructLit(name, fields) => {
                let name = name.clone();
                self.struct_lit(&name, fields, span)
            }
            ExprKind::ArrayLit(_) => {
                err("array literals are only allowed as tensor initializers (`let t: tensor<f32, [3]> = [...]`)", span)
            }
        }
    }

    fn binary(&mut self, op: BinOp, lhs: &mut Expr, rhs: &mut Expr, expected: Option<Type>, span: Span) -> Result<Type> {
        if matches!(op, BinOp::And | BinOp::Or) {
            for side in [lhs, rhs] {
                let t = self.expr(side, Some(Type::BOOL))?;
                expect_type(Type::BOOL, t, side.span)?;
            }
            return Ok(Type::BOOL);
        }
        let probe_l = !is_untyped(lhs);
        let lt = if probe_l { self.expr(lhs, None)? } else { Type::VOID };
        if op == BinOp::MatMul || lt.is_tensor() {
            return self.tensor_binary(op, lhs, rhs, span);
        }
        if let Some((pointee, _)) = lt.as_ptr() {
            if matches!(op, BinOp::Add | BinOp::Sub) {
                let it = self.expr(rhs, Some(Type::I64))?;
                if !it.is_int() {
                    return err(format!("pointer offsets must be integers, found `{it}`"), rhs.span);
                }
                let _ = pointee;
                return Ok(lt);
            }
        }
        if let Some((elem, _)) = lt.as_vec() {
            let hint = if is_untyped(rhs) { elem } else { lt };
            let rt = self.expr(rhs, Some(hint))?;
            if !op.is_arithmetic() || (rt != lt && rt != elem) || op == BinOp::Rem && elem.is_float() {
                return err(format!("operator `{}` is not defined for `{lt}` and `{rt}`", op.symbol()), span);
            }
            return Ok(lt);
        }
        // Scalars (possibly with an untyped literal on the left).
        let hint = if op.is_comparison() { None } else { expected };
        let rt_probe = if !probe_l { self.expr(rhs, None).ok() } else { None };
        if rt_probe.is_some_and(|t| t.is_tensor()) {
            return self.tensor_binary(op, lhs, rhs, span);
        }
        let operand = self.unify_operands(lhs, rhs, hint)?;
        if op.is_comparison() {
            let ok = operand.is_numeric()
                || ((operand == Type::BOOL || operand.as_ptr().is_some()) && matches!(op, BinOp::Eq | BinOp::Ne));
            if !ok {
                return err(format!("operator `{}` is not defined for `{operand}`", op.symbol()), span);
            }
            return Ok(Type::BOOL);
        }
        if op.is_bitwise() {
            if !operand.is_int() {
                return err(format!("operator `{}` needs integers, found `{operand}`", op.symbol()), span);
            }
            return Ok(operand);
        }
        check_arith(op, operand, span)?;
        Ok(operand)
    }

    /// Checks both operands and requires the same type; a literal-only side adapts.
    pub(crate) fn unify_operands(&mut self, lhs: &mut Expr, rhs: &mut Expr, hint: Option<Type>) -> Result<Type> {
        let hint = match hint {
            None if is_untyped(lhs) && is_untyped(rhs) => {
                Some(if has_float(lhs) || has_float(rhs) { Type::F64 } else { Type::I64 })
            }
            h => h,
        };
        let (lt, rt) = if is_untyped(lhs) && !is_untyped(rhs) {
            let rt = self.expr(rhs, hint)?;
            (self.expr(lhs, Some(rt))?, rt)
        } else {
            let lt = self.expr(lhs, hint)?;
            (lt, self.expr(rhs, Some(lt))?)
        };
        if lt != rt {
            return err(
                format!("mismatched operand types `{lt}` and `{rt}` (use `as` to convert explicitly)"),
                rhs.span,
            );
        }
        Ok(lt)
    }

    fn cast(&mut self, inner: &mut Expr, target: &crate::ast::TypeExpr, span: Span) -> Result<Type> {
        let target = self.resolve(target, false)?;
        let hint = if target.is_numeric() && is_untyped(inner) { Some(target) } else { None };
        let from = self.expr(inner, hint)?;
        if from.is_tensor() {
            return self.tensor_cast(from, target, span);
        }
        let num = |t: Type| t.is_numeric() || t == Type::BOOL;
        let ptr_int = |a: Type, b: Type| a.as_ptr().is_some() && (b == Type::U64 || b == Type::I64);
        let ok = (num(from) && target.is_numeric())
            || ptr_int(from, target)
            || ptr_int(target, from)
            || (from.as_ptr().is_some() && target.as_ptr().is_some())
            || (from == target && from.is_value_scalar());
        if !ok {
            return err(format!("cannot cast `{from}` to `{target}`"), span);
        }
        Ok(target)
    }

    fn struct_lit(&mut self, name: &str, fields: &mut [(String, Expr)], span: Span) -> Result<Type> {
        let Some(info) = self.structs.get(name).cloned() else {
            return err(format!("unknown struct `{name}`"), span);
        };
        let mut seen = HashSet::new();
        for (fname, value) in fields.iter_mut() {
            let Some((_, ft)) = info.fields.iter().find(|(n, _)| n == fname) else {
                return err(format!("struct `{name}` has no field `{fname}`"), value.span);
            };
            if !seen.insert(fname.clone()) {
                return err(format!("field `{fname}` is given twice"), value.span);
            }
            if ft.is_tensor() {
                self.tensor_init(*ft, value)?;
            } else {
                let t = self.expr(value, Some(*ft))?;
                expect_type(*ft, t, value.span)?;
                self.consume(value)?;
            }
        }
        Ok(Type::intern(crate::types::Kind::Struct(name.to_string())))
    }
}

/// True if the expression is built only from numeric literals (its type is still flexible).
pub fn is_untyped(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Int(_) | ExprKind::Float(_) => true,
        ExprKind::Unary(UnOp::Neg, inner) => is_untyped(inner),
        ExprKind::Binary(op, l, r) => (op.is_arithmetic() || op.is_bitwise()) && is_untyped(l) && is_untyped(r),
        _ => false,
    }
}

fn has_float(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Float(_) => true,
        ExprKind::Unary(_, inner) => has_float(inner),
        ExprKind::Binary(_, l, r) => has_float(l) || has_float(r),
        _ => false,
    }
}

pub fn int_literal(value: u64, negated: bool, expected: Option<Type>, span: Span) -> Result<Type> {
    let ty = expected.filter(|t| t.is_numeric()).unwrap_or(Type::I64);
    if ty.is_int() {
        let bits = ty.scalar_size().unwrap() * 8;
        let max: u128 = if ty.is_signed() { (1u128 << (bits - 1)) - 1 } else { (1u128 << bits) - 1 };
        let limit = if negated && ty.is_signed() { max + 1 } else { max };
        if value as u128 > limit {
            return err(format!("integer literal `{value}` does not fit in `{ty}`"), span);
        }
    }
    Ok(ty)
}

pub fn check_arith(op: BinOp, ty: Type, span: Span) -> Result<()> {
    if ty.is_numeric() && !(op == BinOp::Rem && ty.is_half()) {
        Ok(())
    } else {
        err(format!("operator `{}` is not defined for `{ty}`", op.symbol()), span)
    }
}

pub fn expect_type(expected: Type, actual: Type, span: Span) -> Result<()> {
    if expected == actual {
        Ok(())
    } else {
        err(format!("type mismatch: expected `{expected}`, found `{actual}`"), span)
    }
}
