//! Semantic analysis: name resolution, static type inference/checking, mutability.
//!
//! Annotates every `Expr` with its type (`Expr::ty`). Rules for v0.1:
//! - No implicit conversions between typed values; use `expr as T`.
//! - Untyped numeric literals adopt the type their context expects
//!   (integer literals default to `i64`, float literals to `f64`).
//! - `let` bindings are immutable; only `var` bindings may be assigned.

use crate::ast::{BinOp, Expr, ExprKind, Program, Stmt, Type, UnOp};
use crate::diagnostics::{CompileError, Result};
use crate::token::Span;
use std::collections::HashMap;

struct Binding {
    ty: Type,
    mutable: bool,
}

#[derive(Default)]
pub struct Sema {
    scope: HashMap<String, Binding>,
}

const RESERVED: &[&str] = &["print", "fn", "if", "else", "while", "for", "return", "struct"];

pub fn check_program(program: &mut Program) -> Result<()> {
    let mut sema = Sema::default();
    for stmt in &mut program.stmts {
        sema.stmt(stmt)?;
    }
    Ok(())
}

impl Sema {
    fn stmt(&mut self, stmt: &mut Stmt) -> Result<()> {
        match stmt {
            Stmt::Decl { name, mutable, ty, init, span } => {
                if RESERVED.contains(&name.as_str()) || Type::from_name(name).is_some() {
                    return Err(CompileError::new(format!("`{name}` is a reserved name"), *span));
                }
                if self.scope.contains_key(name) {
                    return Err(CompileError::new(format!("variable `{name}` is already declared"), *span));
                }
                let actual = self.expr(init, *ty)?;
                if let Some(declared) = ty {
                    expect_type(*declared, actual, init.span)?;
                }
                *ty = Some(actual);
                self.scope.insert(name.clone(), Binding { ty: actual, mutable: *mutable });
            }
            Stmt::Assign { name, op, value, span } => {
                let binding = self.lookup(name, *span)?;
                let (target, mutable) = (binding.ty, binding.mutable);
                if !mutable {
                    return Err(CompileError::new(
                        format!("cannot assign to immutable variable `{name}` (declare it with `var`)"),
                        *span,
                    ));
                }
                let actual = self.expr(value, Some(target))?;
                expect_type(target, actual, value.span)?;
                if let Some(op) = op {
                    check_arith(*op, target, *span)?;
                }
            }
            Stmt::Print { args, .. } => {
                for arg in args {
                    self.expr(arg, None)?;
                }
            }
        }
        Ok(())
    }

    fn lookup(&self, name: &str, span: Span) -> Result<&Binding> {
        self.scope
            .get(name)
            .ok_or_else(|| CompileError::new(format!("undeclared variable `{name}`"), span))
    }

    /// Type-checks `e`, preferring `expected` for untyped literals, and records the type.
    fn expr(&mut self, e: &mut Expr, expected: Option<Type>) -> Result<Type> {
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
            ExprKind::Var(name) => Ok(self.lookup(name, span)?.ty),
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
                    || from == target;
                if !ok {
                    return Err(CompileError::new(format!("cannot cast `{from}` to `{target}`"), span));
                }
                Ok(target)
            }
        }
    }

    /// Checks both operands of a binary operator and requires them to have the same type.
    /// A literal-only side adopts the type of the other side.
    fn unify_operands(&mut self, lhs: &mut Expr, rhs: &mut Expr, hint: Option<Type>) -> Result<Type> {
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
fn is_untyped(e: &Expr) -> bool {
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

fn check_arith(op: BinOp, ty: Type, span: Span) -> Result<()> {
    if ty.is_numeric() {
        Ok(())
    } else {
        Err(CompileError::new(format!("operator `{}` is not defined for `{ty}`", op.symbol()), span))
    }
}

fn expect_type(expected: Type, actual: Type, span: Span) -> Result<()> {
    if expected == actual {
        Ok(())
    } else {
        Err(CompileError::new(format!("type mismatch: expected `{expected}`, found `{actual}`"), span))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{lexer::Lexer, parser::Parser};

    fn check(src: &str) -> Result<Program> {
        let mut prog = Parser::new(Lexer::new(src).tokenize()?).parse_program()?;
        check_program(&mut prog)?;
        Ok(prog)
    }

    #[test]
    fn literals_adapt_to_context() {
        let prog = check("let a: f32 = 1 + 2.5; let b: u8 = 255; let c: i8 = -128;").unwrap();
        let Stmt::Decl { ty, .. } = &prog.stmts[0] else { panic!() };
        assert_eq!(*ty, Some(Type::F32));
    }

    #[test]
    fn rejects_implicit_conversion() {
        let err = check("let a = 1; let b = 2.0; let c = a + b;").unwrap_err();
        assert!(err.message.contains("mismatched"), "{}", err.message);
        assert!(check("let a = 1; let b = 2.0; let c = a as f64 + b;").is_ok());
    }

    #[test]
    fn rejects_overflowing_literal() {
        assert!(check("let b: u8 = 256;").is_err());
        assert!(check("let b: i8 = -129;").is_err());
    }

    #[test]
    fn enforces_mutability() {
        assert!(check("let a = 1; a = 2;").is_err());
        assert!(check("var a = 1; a += 2;").is_ok());
    }

    #[test]
    fn rejects_undeclared_and_redeclared() {
        assert!(check("print(x);").is_err());
        assert!(check("let x = 1; let x = 2;").is_err());
    }
}
