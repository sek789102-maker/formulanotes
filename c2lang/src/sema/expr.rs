//! Expression type checking.

use super::Sema;
use crate::ast::{BinOp, Expr, ExprKind, Type, UnOp};
use crate::diagnostics::{CompileError, Result};
use crate::token::Span;

/// Builtin functions: name, parameter kind, result.
/// `Float1`: one float arg (untyped literals → f64), result = arg type.
/// `Num1`/`Num2`: one/two numeric args of the same type, result = that type.
#[derive(Clone, Copy)]
enum Builtin {
    Now,
    Threads,
    Float1,
    Num1,
    Num2,
}

fn builtin(name: &str) -> Option<Builtin> {
    Some(match name {
        "now" => Builtin::Now,
        "threads" => Builtin::Threads,
        "sqrt" | "exp" | "log" | "tanh" | "sin" | "cos" | "round" | "floor" | "ceil" => Builtin::Float1,
        "abs" => Builtin::Num1,
        "min" | "max" => Builtin::Num2,
        _ => return None,
    })
}

pub fn is_builtin(name: &str) -> bool {
    builtin(name).is_some()
}

impl Sema {
    /// Type-checks `e`, preferring `expected` for untyped literals, and records the type.
    pub(super) fn expr(&mut self, e: &mut Expr, expected: Option<Type>) -> Result<Type> {
        let ty = self.expr_inner(e, expected)?;
        e.ty = Some(ty);
        Ok(ty)
    }

    fn expr_inner(&mut self, e: &mut Expr, expected: Option<Type>) -> Result<Type> {
        let span = e.span;
        match &mut e.kind {
            ExprKind::Int(v) => int_literal(*v, false, expected, span),
            ExprKind::Float(_) => match expected {
                Some(t) if t.is_float() => Ok(t),
                _ => Ok(Type::F64),
            },
            ExprKind::Bool(_) => Ok(Type::Bool),
            ExprKind::Str(_) => Ok(Type::Str),
            ExprKind::Var(name) => {
                let ty = self.lookup(name, span)?.0.ty;
                if let Type::Tensor(_) = ty {
                    return Err(CompileError::new(
                        format!("tensor `{name}` must be indexed, e.g. `{name}[i]`"),
                        span,
                    ));
                }
                Ok(ty)
            }
            ExprKind::Unary(UnOp::Neg, inner) => {
                let ty = if let ExprKind::Int(v) = inner.kind {
                    let ty = int_literal(v, true, expected, inner.span)?;
                    inner.ty = Some(ty);
                    ty
                } else {
                    self.expr(inner, expected)?
                };
                if !ty.is_numeric() || (ty.is_int() && !ty.is_signed()) {
                    return Err(CompileError::new(format!("cannot negate a value of type `{ty}`"), span));
                }
                Ok(ty)
            }
            ExprKind::Unary(UnOp::Not, inner) => {
                let ty = self.expr(inner, Some(Type::Bool))?;
                expect_type(Type::Bool, ty, inner.span)?;
                Ok(Type::Bool)
            }
            ExprKind::Binary(op, lhs, rhs) => {
                let op = *op;
                if matches!(op, BinOp::And | BinOp::Or) {
                    for side in [lhs, rhs] {
                        let t = self.expr(side, Some(Type::Bool))?;
                        expect_type(Type::Bool, t, side.span)?;
                    }
                    return Ok(Type::Bool);
                }
                let hint = if op.is_comparison() { None } else { expected };
                let operand = self.unify_operands(lhs, rhs, hint)?;
                if op.is_comparison() {
                    let ok = operand.is_numeric()
                        || (operand == Type::Bool && matches!(op, BinOp::Eq | BinOp::Ne));
                    if !ok {
                        return Err(CompileError::new(
                            format!("operator `{}` is not defined for `{operand}`", op.symbol()),
                            span,
                        ));
                    }
                    return Ok(Type::Bool);
                }
                check_arith(op, operand, span)?;
                Ok(operand)
            }
            ExprKind::Cast(inner, target) => {
                let target = *target;
                let hint = if target.is_numeric() { Some(target) } else { None };
                let from = self.expr(inner, if is_untyped(inner) { hint } else { None })?;
                let ok = (from.is_numeric() || from == Type::Bool) && target.is_numeric()
                    || (from == target && !matches!(from, Type::Tensor(_)));
                if !ok {
                    return Err(CompileError::new(format!("cannot cast `{from}` to `{target}`"), span));
                }
                Ok(target)
            }
            ExprKind::Index(name, idx) => {
                let ty = self.lookup(name, span)?.0.ty;
                let name = name.clone();
                self.index(&name, ty, idx, span)
            }
            ExprKind::Call(name, args) => {
                let name = name.clone();
                self.call(&name, args, expected, span)
            }
            ExprKind::ArrayLit(_) => Err(CompileError::new(
                "array literals are only allowed as tensor initializers (`let t: tensor<f32, [3]> = [...]`)",
                span,
            )),
        }
    }

    /// Checks `name[idx...]` against the tensor's static shape and returns the element type.
    pub(super) fn index(&mut self, name: &str, ty: Type, idx: &mut [Expr], span: Span) -> Result<Type> {
        let Type::Tensor(t) = ty else {
            return Err(CompileError::new(format!("`{name}` has type `{ty}` and cannot be indexed"), span));
        };
        if idx.len() != t.dims().len() {
            return Err(CompileError::new(
                format!("`{name}` has rank {} but {} indices were given", t.dims().len(), idx.len()),
                span,
            ));
        }
        for (i, (e, &dim)) in idx.iter_mut().zip(t.dims()).enumerate() {
            let ity = self.expr(e, None)?;
            if !ity.is_int() {
                return Err(CompileError::new(format!("tensor index must be an integer, found `{ity}`"), e.span));
            }
            // Indices are unchecked at runtime (zero overhead); constants are checked here.
            let constant = match &e.kind {
                ExprKind::Int(v) => Some(*v),
                ExprKind::Unary(UnOp::Neg, inner) if matches!(inner.kind, ExprKind::Int(v) if v > 0) => {
                    Some(u64::MAX)
                }
                _ => None,
            };
            if let Some(v) = constant.filter(|v| *v >= dim) {
                let shown = if v == u64::MAX { "negative".to_string() } else { v.to_string() };
                return Err(CompileError::new(
                    format!("index {shown} is out of bounds for dimension {i} of `{name}` (size {dim})"),
                    e.span,
                ));
            }
        }
        Ok(t.elem())
    }

    fn call(&mut self, name: &str, args: &mut [Expr], expected: Option<Type>, span: Span) -> Result<Type> {
        let Some(kind) = builtin(name) else {
            return Err(CompileError::new(format!("unknown function `{name}`"), span));
        };
        let arity = match kind {
            Builtin::Now | Builtin::Threads => 0,
            Builtin::Float1 | Builtin::Num1 => 1,
            Builtin::Num2 => 2,
        };
        if args.len() != arity {
            return Err(CompileError::new(
                format!("`{name}` expects {arity} argument(s), found {}", args.len()),
                span,
            ));
        }
        match kind {
            Builtin::Now => Ok(Type::F64),
            Builtin::Threads => Ok(Type::I64),
            Builtin::Float1 => {
                let hint = expected.filter(|t| t.is_float()).or(Some(Type::F64));
                let ty = self.expr(&mut args[0], hint)?;
                if !ty.is_float() {
                    return Err(CompileError::new(
                        format!("`{name}` expects a float (`f32`/`f64`), found `{ty}`"),
                        args[0].span,
                    ));
                }
                Ok(ty)
            }
            Builtin::Num1 | Builtin::Num2 => {
                let ty = if let [a, b] = args {
                    self.unify_operands(a, b, expected)?
                } else {
                    self.expr(&mut args[0], expected)?
                };
                if !ty.is_numeric() {
                    return Err(CompileError::new(format!("`{name}` expects numbers, found `{ty}`"), span));
                }
                Ok(ty)
            }
        }
    }

    /// Checks both operands of a binary operator and requires them to have the same type.
    /// A literal-only side adopts the type of the other side.
    pub(super) fn unify_operands(&mut self, lhs: &mut Expr, rhs: &mut Expr, hint: Option<Type>) -> Result<Type> {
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
            return Err(CompileError::new(
                format!("mismatched operand types `{lt}` and `{rt}` (use `as` to convert explicitly)"),
                rhs.span,
            ));
        }
        Ok(lt)
    }
}

/// True if the expression is built only from numeric literals (its type is still flexible).
pub fn is_untyped(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Int(_) | ExprKind::Float(_) => true,
        ExprKind::Unary(UnOp::Neg, inner) => is_untyped(inner),
        ExprKind::Binary(op, l, r) => op.is_arithmetic() && is_untyped(l) && is_untyped(r),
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

fn int_literal(value: u64, negated: bool, expected: Option<Type>, span: Span) -> Result<Type> {
    let ty = match expected {
        Some(t) if t.is_numeric() => t,
        _ => Type::I64,
    };
    if ty.is_int() {
        let max: u128 = match ty {
            Type::I8 => i8::MAX as u128,
            Type::I16 => i16::MAX as u128,
            Type::I32 => i32::MAX as u128,
            Type::I64 => i64::MAX as u128,
            Type::U8 => u8::MAX as u128,
            Type::U16 => u16::MAX as u128,
            Type::U32 => u32::MAX as u128,
            _ => u64::MAX as u128,
        };
        let limit = if negated && ty.is_signed() { max + 1 } else { max };
        if value as u128 > limit {
            return Err(CompileError::new(format!("integer literal `{value}` does not fit in `{ty}`"), span));
        }
    }
    Ok(ty)
}

pub fn check_arith(op: BinOp, ty: Type, span: Span) -> Result<()> {
    if ty.is_numeric() {
        Ok(())
    } else {
        Err(CompileError::new(format!("operator `{}` is not defined for `{ty}`", op.symbol()), span))
    }
}

pub fn expect_type(expected: Type, actual: Type, span: Span) -> Result<()> {
    if expected == actual {
        Ok(())
    } else {
        Err(CompileError::new(format!("type mismatch: expected `{expected}`, found `{actual}`"), span))
    }
}
