//! Typing of tensor and SIMD builtins: constructors, shape queries, NN ops, I/O, vectors.

use super::expr::expect_type;
use super::place::Access;
use super::Sema;
use crate::ast::{Expr, ExprKind};
use crate::diagnostics::{err, Result};
use crate::token::Span;
use crate::types::{Dim, Storage, Type};

fn is_place(e: &Expr) -> bool {
    matches!(e.kind, ExprKind::Var(_) | ExprKind::Field(..) | ExprKind::Index(..))
}

fn tensor_arg(s: &mut Sema, e: &mut Expr, name: &str, write: bool) -> Result<(Type, Vec<Dim>, Storage)> {
    let t = if write { s.place_access(e, Access::WriteElem)? } else { s.expr(e, None)? };
    t.as_tensor().ok_or_else(|| crate::diagnostics::CompileError::new(format!("`{name}` needs a tensor, found `{t}`"), e.span))
}

fn float_tensor(s: &mut Sema, e: &mut Expr, name: &str) -> Result<(Type, Vec<Dim>, Storage)> {
    let (elem, dims, st) = tensor_arg(s, e, name, false)?;
    if !elem.is_float() {
        return err(format!("`{name}` needs a float tensor, found `{}`", e.ty()), e.span);
    }
    Ok((elem, dims, st))
}

pub(super) fn check(s: &mut Sema, name: &str, args: &mut [Expr], expected: Option<Type>, span: Span) -> Result<Type> {
    match name {
        "zeros" | "full" => {
            let Some((elem, dims, _)) = expected.and_then(|t| t.as_tensor()) else {
                return err(format!("`{name}(...)` needs a declared tensor type, e.g. `let x: tensor<f32, [?, 64]> = {name}(...)`"), span);
            };
            let skip = usize::from(name == "full");
            if args.len() != dims.len() + skip {
                return err(format!("`{name}` for a rank-{} tensor takes {} argument(s)", dims.len(), dims.len() + skip), span);
            }
            if name == "full" {
                let t = s.expr(&mut args[0], Some(elem))?;
                expect_type(elem, t, args[0].span)?;
            }
            for (a, d) in args[skip..].iter_mut().zip(&dims) {
                let t = s.expr(a, Some(Type::I64))?;
                expect_type(Type::I64, t, a.span)?;
                if let (Dim::Fixed(n), Some(super::ConstVal::Int(v))) = (d, s.const_eval(a)) {
                    if *n as i128 != v {
                        return err(format!("dimension {v} does not match the declared size {n}"), a.span);
                    }
                }
            }
            Ok(Type::tensor(elem, dims, Storage::Heap))
        }
        "shape" => {
            s.arity(name, args, 2, span)?;
            let (_, dims, _) = tensor_arg(s, &mut args[0], name, false)?;
            let t = s.expr(&mut args[1], Some(Type::I64))?;
            expect_type(Type::I64, t, args[1].span)?;
            match s.const_eval(&args[1]) {
                Some(super::ConstVal::Int(a)) if a >= 0 && (a as usize) < dims.len() => {
                    args[1].kind = ExprKind::Int(a as u64); // folded for codegen
                    Ok(Type::I64)
                }
                _ => err(format!("`shape` needs a constant axis in 0..{}", dims.len()), args[1].span),
            }
        }
        "transpose" => {
            s.arity(name, args, 1, span)?;
            let (elem, dims, _) = tensor_arg(s, &mut args[0], name, false)?;
            if dims.len() != 2 {
                return err("`transpose` needs a 2-D tensor", span);
            }
            // A place is transposed as a zero-copy view; a temporary is materialized.
            let storage = if is_place(&args[0]) { Storage::View } else { Storage::Heap };
            Ok(Type::tensor(elem, vec![dims[1], dims[0]], storage))
        }
        "softmax" => {
            s.arity(name, args, 1, span)?;
            let (elem, dims, _) = float_tensor(s, &mut args[0], name)?;
            Ok(Type::tensor(elem, dims, Storage::Heap))
        }
        "layernorm" => {
            if args.len() != 3 && args.len() != 4 {
                return err("`layernorm(x, gamma, beta[, eps])` takes 3 or 4 arguments", span);
            }
            let (elem, dims, _) = float_tensor(s, &mut args[0], name)?;
            for p in args[1..3].iter_mut() {
                let (pe, pd, _) = tensor_arg(s, p, name, false)?;
                let last = *dims.last().unwrap();
                let ok = pe == elem && pd.len() == 1 && !matches!((pd[0], last), (Dim::Fixed(a), Dim::Fixed(b)) if a != b);
                if !ok {
                    return err(format!("layernorm gamma/beta must be `tensor<{elem}, [{}]>`", fmt_dim(last)), p.span);
                }
            }
            if let Some(eps) = args.get_mut(3) {
                let t = s.expr(eps, Some(Type::F32))?;
                expect_type(Type::F32, t, eps.span)?;
            }
            Ok(Type::tensor(elem, dims, Storage::Heap))
        }
        "sum" => {
            if args.is_empty() || args.len() > 2 {
                return err("`sum(x)` or `sum(x, axis)`", span);
            }
            let (elem, dims, _) = tensor_arg(s, &mut args[0], name, false)?;
            let acc = if elem.is_half() { Type::F32 } else if elem.is_int() { Type::I64 } else { elem };
            if args.len() == 1 {
                return Ok(acc);
            }
            let t = s.expr(&mut args[1], Some(Type::I64))?;
            expect_type(Type::I64, t, args[1].span)?;
            match s.const_eval(&args[1]) {
                Some(super::ConstVal::Int(a)) if a >= 0 && (a as usize) < dims.len() && dims.len() > 1 => {
                    let mut out = dims.clone();
                    out.remove(a as usize);
                    args[1].kind = ExprKind::Int(a as u64); // folded for codegen
                    Ok(Type::tensor(acc, out, Storage::Heap))
                }
                _ => err(format!("`sum` axis must be a constant in 0..{} (rank >= 2)", dims.len()), args[1].span),
            }
        }
        "save" | "load" => {
            s.arity(name, args, 2, span)?;
            let t = s.expr(&mut args[0], None)?;
            expect_type(Type::STR, t, args[0].span)?;
            tensor_arg(s, &mut args[1], name, name == "load")?;
            Ok(Type::BOOL)
        }
        "vload" | "vstore" => {
            s.arity(name, args, if name == "vload" { 2 } else { 3 }, span)?;
            let (elem, _, storage) = tensor_arg(s, &mut args[0], name, name == "vstore")?;
            if storage == Storage::View {
                return err(format!("`{name}` needs a contiguous tensor (not a view)"), args[0].span);
            }
            let t = s.expr(&mut args[1], Some(Type::I64))?;
            expect_type(Type::I64, t, args[1].span)?;
            if name == "vstore" {
                let v = s.expr(&mut args[2], None)?;
                return match v.as_vec() {
                    Some((ve, _)) if ve == elem => Ok(Type::VOID),
                    _ => err(format!("`vstore` needs a `vec<{elem}, N>`, found `{v}`"), args[2].span),
                };
            }
            match expected.and_then(|t| t.as_vec().map(|v| (t, v))) {
                Some((t, (ve, _))) if ve == elem => Ok(t),
                _ => err(format!("`vload` needs a declared `vec<{elem}, N>` type"), span),
            }
        }
        "splat" => {
            s.arity(name, args, 1, span)?;
            let Some((t, (elem, _))) = expected.and_then(|t| t.as_vec().map(|v| (t, v))) else {
                return err("`splat(x)` needs a declared `vec<T, N>` type", span);
            };
            let a = s.expr(&mut args[0], Some(elem))?;
            expect_type(elem, a, args[0].span)?;
            Ok(t)
        }
        _ => {
            s.arity(name, args, 1, span)?; // hsum
            let v = s.expr(&mut args[0], None)?;
            v.as_vec().map(|(e, _)| e).ok_or_else(|| {
                crate::diagnostics::CompileError::new(format!("`hsum` needs a vector, found `{v}`"), args[0].span)
            })
        }
    }
}

fn fmt_dim(d: Dim) -> String {
    match d {
        Dim::Fixed(n) => n.to_string(),
        Dim::Dyn => "?".into(),
    }
}
