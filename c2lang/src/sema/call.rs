//! Calls: user functions, `extern "C"` functions, builtins and kernel launches.

use super::expr::{expect_type, is_untyped};
use super::place::Access;
use super::Sema;
use crate::ast::{Expr, ExprKind, UnOp};
use crate::diagnostics::{err, Result};
use crate::token::Span;
use crate::types::Type;

/// Scalar math builtins taking one float (`f16`..`f64`) and returning the same type.
/// They also apply elementwise to tensors.
pub const UNARY_MATH: &[&str] =
    &["sqrt", "exp", "log", "tanh", "sin", "cos", "round", "floor", "ceil", "sigmoid", "relu", "gelu"];

const SCALAR: &[&str] = &["now", "threads", "abs", "min", "max", "fma", "exit", "cstr", "mmio_sim"];
const ATOMIC: &[&str] = &["atomic_load", "atomic_store", "atomic_add", "atomic_sub", "atomic_cas"];
const GPU: &[&str] = &["device_alloc", "to_device", "to_host"];
const GPU_IDS: &[&str] = &["global_id", "thread_id", "block_id", "block_dim", "grid_dim"];

/// Names that user functions may not take.
pub fn is_reserved(name: &str) -> bool {
    name == "print"
        || UNARY_MATH.contains(&name)
        || SCALAR.contains(&name)
        || ATOMIC.contains(&name)
        || GPU.contains(&name)
        || GPU_IDS.contains(&name)
        || super::tensor::TENSOR_BUILTINS.contains(&name)
}

impl Sema {
    pub(super) fn call(&mut self, name: &str, args: &mut [Expr], expected: Option<Type>, span: Span) -> Result<Type> {
        if let Some(sig) = self.fns.get(name).cloned() {
            if sig.kernel {
                return err(format!("`{name}` is a kernel; start it with `launch {name}[grid, block](...)`"), span);
            }
            if self.in_kernel() && !sig.is_extern {
                return err("kernels can only call builtin math functions", span);
            }
            if args.len() != sig.params.len() {
                return err(format!("`{name}` expects {} argument(s), found {}", sig.params.len(), args.len()), span);
            }
            for (arg, &p) in args.iter_mut().zip(&sig.params) {
                self.argument(arg, p)?;
            }
            return Ok(sig.ret);
        }
        if let Some(t) = self.tensor_builtin(name, args, expected, span)? {
            return Ok(t);
        }
        if GPU_IDS.contains(&name) {
            if !self.in_kernel() {
                return err(format!("`{name}()` is only available inside `@kernel` functions"), span);
            }
            self.arity(name, args, 0, span)?;
            return Ok(Type::I64);
        }
        if ATOMIC.contains(&name) {
            return self.atomic_call(name, args, span);
        }
        if GPU.contains(&name) {
            return self.gpu_call(name, args, expected, span);
        }
        match name {
            "now" | "threads" => {
                self.arity(name, args, 0, span)?;
                Ok(if name == "now" { Type::F64 } else { Type::I64 })
            }
            "exit" => {
                self.arity(name, args, 1, span)?;
                let t = self.expr(&mut args[0], Some(Type::I32))?;
                expect_type(Type::I32, t, args[0].span)?;
                Ok(Type::VOID)
            }
            "cstr" => {
                self.arity(name, args, 1, span)?;
                let t = self.expr(&mut args[0], None)?;
                expect_type(Type::STR, t, args[0].span)?;
                Ok(Type::ptr(Type::U8, false))
            }
            "mmio_sim" => {
                self.arity(name, args, 1, span)?;
                let t = self.expr(&mut args[0], Some(Type::I64))?;
                expect_type(Type::I64, t, args[0].span)?;
                Ok(Type::ptr(Type::U32, true))
            }
            "abs" | "min" | "max" | "fma" => {
                let n = match name {
                    "abs" => 1,
                    "fma" => 3,
                    _ => 2,
                };
                self.arity(name, args, n, span)?;
                let t = self.same_type_args(args, expected)?;
                let ok = if name == "fma" { t.is_float() || t.as_vec().is_some() } else { t.is_numeric() };
                if !ok {
                    return err(format!("`{name}` is not defined for `{t}`"), span);
                }
                Ok(t)
            }
            _ if UNARY_MATH.contains(&name) => {
                self.arity(name, args, 1, span)?;
                let hint = expected.filter(|t| t.is_float()).or(Some(Type::F64));
                let hint = if is_untyped(&args[0]) { hint } else { None };
                let t = self.expr(&mut args[0], hint)?;
                if !t.is_float() {
                    return err(format!("`{name}` expects a float (`f16`/`bf16`/`f32`/`f64`), found `{t}`"), args[0].span);
                }
                Ok(t)
            }
            _ => err(format!("unknown function `{name}`"), span),
        }
    }

    pub(super) fn arity(&self, name: &str, args: &[Expr], n: usize, span: Span) -> Result<()> {
        if args.len() != n {
            return err(format!("`{name}` expects {n} argument(s), found {}", args.len()), span);
        }
        Ok(())
    }

    /// All arguments must share one type; literals adapt to the first typed one.
    fn same_type_args(&mut self, args: &mut [Expr], expected: Option<Type>) -> Result<Type> {
        let anchor = args.iter().position(|a| !is_untyped(a));
        let t = match anchor {
            Some(i) => self.expr(&mut args[i], expected)?,
            None => {
                let (first, _) = args.split_first_mut().unwrap();
                self.expr(first, expected.or(None))?
            }
        };
        for a in args.iter_mut() {
            let at = self.expr(a, Some(t))?;
            expect_type(t, at, a.span)?;
        }
        Ok(t)
    }

    /// Checks one argument against a parameter type (by value or by reference).
    fn argument(&mut self, arg: &mut Expr, param: Type) -> Result<()> {
        if let Some((inner, mutable)) = param.as_ref() {
            let is_place = matches!(
                arg.kind,
                ExprKind::Var(_) | ExprKind::Field(..) | ExprKind::Index(..) | ExprKind::Unary(UnOp::Deref, _)
            );
            let access = if inner.as_atomic().is_some() || self.is_pinned(inner) || !mutable {
                Access::Read
            } else if inner.is_tensor() {
                Access::WriteElem
            } else {
                Access::Write
            };
            if mutable && !is_place {
                return err("a `&mut` argument must be a variable, field or element", arg.span);
            }
            let t = if is_place { self.place_access(arg, access)? } else { self.expr(arg, Some(inner))? };
            if inner.is_tensor() && t.is_tensor() && self.tensor_fits(inner, t) {
                return Ok(());
            }
            return expect_type(inner, t, arg.span);
        }
        let t = self.expr(arg, Some(param))?;
        if param == Type::STR || t == param || (param.is_tensor() && t.is_tensor() && self.tensor_fits(param, t)) {
            return self.consume(arg);
        }
        expect_type(param, t, arg.span)
    }

    fn atomic_call(&mut self, name: &str, args: &mut [Expr], span: Span) -> Result<Type> {
        let n = match name {
            "atomic_load" => 1,
            "atomic_cas" => 3,
            _ => 2,
        };
        self.arity(name, args, n, span)?;
        let at = self.place_access(&mut args[0], Access::Read)?;
        let Some(inner) = at.as_atomic() else {
            return err(format!("`{name}` needs an `atomic<T>` variable, found `{at}`"), args[0].span);
        };
        for a in args[1..].iter_mut() {
            let t = self.expr(a, Some(inner))?;
            expect_type(inner, t, a.span)?;
        }
        if matches!(name, "atomic_add" | "atomic_sub") && !inner.is_numeric() {
            return err(format!("`{name}` is not defined for `{inner}`"), span);
        }
        Ok(match name {
            "atomic_store" => Type::VOID,
            "atomic_cas" => Type::BOOL,
            _ => inner,
        })
    }

    fn gpu_call(&mut self, name: &str, args: &mut [Expr], expected: Option<Type>, span: Span) -> Result<Type> {
        if self.in_kernel() {
            return err(format!("`{name}` is a host function and cannot be used inside kernels"), span);
        }
        match name {
            "device_alloc" => {
                self.arity(name, args, 1, span)?;
                let Some(t) = expected.filter(|t| t.as_device().is_some()) else {
                    return err("`device_alloc(n)` needs a declared type, e.g. `let d: device<f32> = device_alloc(n);`", span);
                };
                let n = self.expr(&mut args[0], Some(Type::I64))?;
                expect_type(Type::I64, n, args[0].span)?;
                Ok(t)
            }
            _ => {
                self.arity(name, args, 2, span)?;
                let (dev_i, host_i) = if name == "to_device" { (0, 1) } else { (1, 0) };
                let dt = self.place_access(&mut args[dev_i], Access::Read)?;
                let Some(delem) = dt.as_device() else {
                    return err(format!("`{name}` needs a `device<T>` buffer, found `{dt}`"), args[dev_i].span);
                };
                let access = if name == "to_host" { Access::WriteElem } else { Access::Read };
                let ht = self.place_access(&mut args[host_i], access)?;
                match ht.as_tensor() {
                    Some((elem, _, _)) if elem == delem => Ok(Type::VOID),
                    _ => err(format!("`{name}` copies between `{dt}` and a tensor of `{delem}`, found `{ht}`"), args[host_i].span),
                }
            }
        }
    }

    pub(super) fn launch(&mut self, kernel: &str, grid: &mut Expr, block: &mut Expr, args: &mut [Expr], span: Span) -> Result<()> {
        if self.in_kernel() || !self.regions.is_empty() {
            return err("`launch` is only allowed in host code outside parallel loops", span);
        }
        let Some(sig) = self.fns.get(kernel).cloned().filter(|s| s.kernel) else {
            return err(format!("`{kernel}` is not a `@kernel fn`"), span);
        };
        for e in [grid, block] {
            let t = self.expr(e, Some(Type::I64))?;
            expect_type(Type::I64, t, e.span)?;
        }
        if args.len() != sig.params.len() {
            return err(format!("kernel `{kernel}` expects {} argument(s), found {}", sig.params.len(), args.len()), span);
        }
        for (arg, &p) in args.iter_mut().zip(&sig.params) {
            let t = if p.as_device().is_some() {
                self.place_access(arg, Access::Read)?
            } else {
                self.expr(arg, Some(p))?
            };
            expect_type(p, t, arg.span)?;
        }
        Ok(())
    }
}

