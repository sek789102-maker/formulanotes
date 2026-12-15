//! Tensor typing: element access, zero-copy slicing, broadcasting algebra, matmul,
//! NN builtins, initialization and assignment.

use super::expr::{expect_type, is_untyped};
use super::{ConstVal, Sema};
use crate::ast::{BinOp, Expr, ExprKind, IndexArg};
use crate::diagnostics::{err, Result};
use crate::token::Span;
use crate::types::{static_len, Dim, Storage, Type};

pub const TENSOR_BUILTINS: &[&str] = &[
    "zeros", "full", "shape", "transpose", "softmax", "layernorm", "sum", "save", "load", "vload", "vstore",
    "splat", "hsum",
];

impl Sema {
    fn const_int(&self, e: &Expr) -> Option<i128> {
        match self.const_eval(e) {
            Some(ConstVal::Int(v)) => Some(v),
            _ => None,
        }
    }

    fn int_arg(&mut self, e: &mut Expr, what: &str) -> Result<()> {
        let t = self.expr(e, None)?;
        if !t.is_int() {
            return err(format!("{what} must be an integer, found `{t}`"), e.span);
        }
        Ok(())
    }

    /// `base[args]` for tensors, pointers, device buffers (in kernels) and vectors.
    pub(super) fn index(&mut self, bt: Type, args: &mut [IndexArg], span: Span) -> Result<Type> {
        if let Some((pointee, _)) = bt.as_ptr() {
            let Some(e) = single(args) else { return err("pointers take exactly one index `p[i]`", span) };
            self.int_arg(e, "a pointer index")?;
            return Ok(pointee);
        }
        if let Some(elem) = bt.as_device() {
            if !self.in_kernel() {
                return err("device memory can only be indexed inside a `@kernel fn` (copy it with `to_host`)", span);
            }
            let Some(e) = single(args) else { return err("device buffers take exactly one index", span) };
            self.int_arg(e, "a device index")?;
            return Ok(elem);
        }
        if let Some((elem, lanes)) = bt.as_vec() {
            let Some(e) = single(args) else { return err("vectors take exactly one lane index", span) };
            self.int_arg(e, "a lane index")?;
            if self.const_int(e).is_some_and(|v| v < 0 || v >= lanes as i128) {
                return err(format!("lane index out of bounds for `{bt}`"), e.span);
            }
            return Ok(elem);
        }
        let Some((elem, dims, _)) = bt.as_tensor() else {
            return err(format!("a value of type `{bt}` cannot be indexed"), span);
        };
        if args.len() != dims.len() {
            return err(format!("tensor has rank {} but {} indices were given", dims.len(), args.len()), span);
        }
        let mut out = Vec::new();
        for (axis, (arg, dim)) in args.iter_mut().zip(&dims).enumerate() {
            let size = match dim {
                Dim::Fixed(n) => Some(*n as i128),
                Dim::Dyn => None,
            };
            let oob = |v: i128, inclusive: bool| v < 0 || size.is_some_and(|n| if inclusive { v > n } else { v >= n });
            match arg {
                IndexArg::At(e) => {
                    self.int_arg(e, "a tensor index")?;
                    if let Some(v) = self.const_int(e).filter(|v| oob(*v, false)) {
                        let n = size.map(|n| n.to_string()).unwrap_or_default();
                        return err(format!("index {v} is out of bounds for dimension {axis} (size {n})"), e.span);
                    }
                }
                IndexArg::Full => out.push(*dim),
                IndexArg::Range(lo, hi) => {
                    let (lo_missing, hi_missing) = (lo.is_none(), hi.is_none());
                    let mut bounds = [None, None];
                    for (k, b) in [lo, hi].into_iter().enumerate() {
                        if let Some(b) = b {
                            self.int_arg(b, "a slice bound")?;
                            bounds[k] = self.const_int(b);
                            if bounds[k].is_some_and(|v| oob(v, true)) {
                                return err(format!("slice bound is out of range for dimension {axis}"), b.span);
                            }
                        }
                    }
                    let lo_v = if lo_missing { Some(0) } else { bounds[0] };
                    let hi_v = if hi_missing { size } else { bounds[1] };
                    out.push(match (lo_v, hi_v) {
                        (Some(a), Some(b)) if b > a => Dim::Fixed((b - a) as u64),
                        (Some(_), Some(_)) => return err("empty slice (end must be greater than start)", span),
                        _ => Dim::Dyn,
                    });
                }
            }
        }
        if out.is_empty() {
            Ok(elem)
        } else {
            Ok(Type::tensor(elem, out, Storage::View))
        }
    }

    /// Can a value of tensor type `actual` be stored where `target` is expected?
    pub(crate) fn tensor_fits(&self, target: Type, actual: Type) -> bool {
        let (Some((te, td, _)), Some((ae, ad, _))) = (target.as_tensor(), actual.as_tensor()) else {
            return false;
        };
        te == ae
            && td.len() == ad.len()
            && td.iter().zip(&ad).all(|(a, b)| !matches!((a, b), (Dim::Fixed(x), Dim::Fixed(y)) if x != y))
    }

    /// Initializer of a declaration (or struct field) whose declared type is a tensor.
    pub(super) fn tensor_init(&mut self, declared: Type, init: &mut Expr) -> Result<Type> {
        let (elem, dims, storage) = declared.as_tensor().unwrap();
        if let ExprKind::ArrayLit(items) = &mut init.kind {
            let Some(len) = static_len(&dims).filter(|_| storage == Storage::Inline) else {
                return err("array literals need a fully static tensor shape", init.span);
            };
            if items.len() as u64 != len {
                return err(format!("`{declared}` has {len} elements but the literal has {}", items.len()), init.span);
            }
            for item in items.iter_mut() {
                let t = self.expr(item, Some(elem))?;
                expect_type(elem, t, item.span)?;
            }
            init.ty = Some(declared);
            return Ok(declared);
        }
        let t = self.expr(init, Some(declared))?;
        if !t.is_tensor() || !self.tensor_fits(declared, t) {
            return expect_type(declared, t, init.span).map(|_| declared);
        }
        self.consume(init)?;
        Ok(declared)
    }

    /// `target = value` / `target op= value` where target is a tensor place: evaluated
    /// elementwise into the existing storage. A scalar value fills / broadcasts.
    pub(super) fn tensor_assign(&mut self, target: Type, op: Option<BinOp>, value: &mut Expr, span: Span) -> Result<()> {
        let (elem, dims, _) = target.as_tensor().unwrap();
        let v = self.expr(value, Some(elem))?;
        if let Some(op) = op {
            if !op.is_arithmetic() || op == BinOp::Rem {
                return err(format!("`{}=` is not defined for tensors", op.symbol()), span);
            }
        }
        if v == elem {
            return Ok(());
        }
        let Some((ve, vd, _)) = v.as_tensor() else {
            return err(format!("cannot assign `{v}` to `{target}`"), value.span);
        };
        if ve != elem {
            return err(format!("element type mismatch: `{target}` vs `{v}` (use `as {elem}`)"), value.span);
        }
        let out = broadcast(&dims, &vd).filter(|out| out.len() == dims.len());
        match out {
            Some(out) if out.iter().zip(&dims).all(|(o, d)| !matches!((o, d), (Dim::Fixed(a), Dim::Fixed(b)) if a != b)) => Ok(()),
            _ => err(format!("shape mismatch: cannot assign `{v}` to `{target}`"), value.span),
        }
    }

    pub(super) fn tensor_binary(&mut self, op: BinOp, lhs: &mut Expr, rhs: &mut Expr, span: Span) -> Result<Type> {
        let (lt, rt) = if is_untyped(lhs) {
            let rt = self.expr(rhs, None)?;
            let hint = rt.as_tensor().map(|t| t.0);
            (self.expr(lhs, hint)?, rt)
        } else {
            let lt = self.expr(lhs, None)?;
            let hint = lt.as_tensor().map(|t| t.0).filter(|_| is_untyped(rhs));
            (lt, self.expr(rhs, hint)?)
        };
        let (l, r) = (lt.as_tensor(), rt.as_tensor());
        if op == BinOp::MatMul {
            let (Some((le, ld, _)), Some((re, rd, _))) = (l, r) else {
                return err(format!("`@` needs two tensors, found `{lt}` and `{rt}`"), span);
            };
            if le != re {
                return err(format!("`@` element types differ: `{le}` vs `{re}` (use `as`)"), span);
            }
            if ld.len() != 2 || rd.len() != 2 {
                return err("`@` multiplies 2-D tensors (matrices)", span);
            }
            if let (Dim::Fixed(k1), Dim::Fixed(k2)) = (ld[1], rd[0]) {
                if k1 != k2 {
                    return err(format!("matmul shape mismatch: `{lt}` @ `{rt}` ({k1} != {k2})"), span);
                }
            }
            let out_elem = if le.is_int() { Type::I32 } else { le };
            if le.is_int() && le != Type::I8 {
                return err("integer matmul is supported for `i8` (quantized, i32 accumulation)", span);
            }
            return Ok(Type::tensor(out_elem, vec![ld[0], rd[1]], Storage::Heap));
        }
        if !matches!(op, BinOp::Add | BinOp::Sub | BinOp::Mul | BinOp::Div) {
            return err(format!("operator `{}` is not defined for tensors", op.symbol()), span);
        }
        let (elem, dims) = match (l, r) {
            (Some((le, ld, _)), Some((re, rd, _))) => {
                if le != re {
                    return err(format!("element types differ: `{lt}` vs `{rt}` (use `as`)"), span);
                }
                let Some(out) = broadcast(&ld, &rd) else {
                    return err(format!("shapes cannot be broadcast together: `{lt}` and `{rt}`"), span);
                };
                (le, out)
            }
            (Some((e, d, _)), None) | (None, Some((e, d, _))) => {
                let s = if lt.is_tensor() { rt } else { lt };
                if s != e {
                    return err(format!("scalar operand must be `{e}` to combine with `{}`", if lt.is_tensor() { lt } else { rt }), span);
                }
                (e, d)
            }
            (None, None) => unreachable!("tensor_binary without tensors"),
        };
        Ok(Type::tensor(elem, dims, Storage::Heap))
    }

    pub(super) fn tensor_cast(&mut self, from: Type, target: Type, span: Span) -> Result<Type> {
        let (_, dims, _) = from.as_tensor().unwrap();
        if !target.is_numeric() {
            return err(format!("tensors are cast elementwise to a number type (`as f16`), not `{target}`"), span);
        }
        Ok(Type::tensor(target, dims, Storage::Heap))
    }

    /// Typing of tensor / SIMD builtins; `None` if `name` is not one of them (or is a
    /// scalar math function applied to a scalar).
    pub(super) fn tensor_builtin(&mut self, name: &str, args: &mut [Expr], expected: Option<Type>, span: Span) -> Result<Option<Type>> {
        let is_math = super::call::UNARY_MATH.contains(&name);
        if !TENSOR_BUILTINS.contains(&name) && !is_math {
            return Ok(None);
        }
        if is_math {
            if args.len() != 1 || is_untyped(&args[0]) {
                return Ok(None);
            }
            let t = self.expr(&mut args[0], None)?;
            let Some((e, d, _)) = t.as_tensor() else { return Ok(None) };
            if !e.is_float() {
                return err(format!("`{name}` needs a float tensor, found `{t}`"), span);
            }
            return Ok(Some(Type::tensor(e, d, Storage::Heap)));
        }
        if self.in_kernel() {
            return err(format!("`{name}` is not available inside kernels"), span);
        }
        super::tensor_ops::check(self, name, args, expected, span).map(Some)
    }
}

fn single(args: &mut [IndexArg]) -> Option<&mut Expr> {
    match args {
        [IndexArg::At(e)] => Some(e),
        _ => None,
    }
}

/// NumPy-style broadcasting of two shapes (aligned at the trailing dimension).
pub fn broadcast(a: &[Dim], b: &[Dim]) -> Option<Vec<Dim>> {
    let n = a.len().max(b.len());
    let mut out = vec![Dim::Dyn; n];
    for (i, slot) in out.iter_mut().enumerate() {
        let da = (i + a.len()).checked_sub(n).map(|k| a[k]);
        let db = (i + b.len()).checked_sub(n).map(|k| b[k]);
        *slot = match (da, db) {
            (Some(x), None) | (None, Some(x)) => x,
            (Some(Dim::Fixed(x)), Some(Dim::Fixed(y))) if x == y || y == 1 => Dim::Fixed(x),
            (Some(Dim::Fixed(1)), Some(y)) => y,
            (Some(Dim::Fixed(_)), Some(Dim::Fixed(_))) => return None,
            (Some(Dim::Fixed(x)), Some(Dim::Dyn)) | (Some(Dim::Dyn), Some(Dim::Fixed(x))) if x != 1 => Dim::Fixed(x),
            _ => Dim::Dyn,
        };
    }
    Some(out)
}
