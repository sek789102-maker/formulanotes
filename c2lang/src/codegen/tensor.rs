//! Tensor values: places, views and slices, constructors, conversions between storage
//! kinds (inline / heap / view), and stores into existing tensors.

use super::types::{cpp_type, tensor_parts};
use super::Gen;
use crate::ast::{BinOp, Expr, ExprKind, IndexArg};
use crate::token::Span;
use crate::types::{Dim, Storage, Type};

impl Gen<'_> {
    /// C++ expression denoting a tensor: an lvalue for places, a `View` for slices and
    /// transposes, a `Heap` prvalue for computed tensors.
    pub(super) fn tensor_code(&mut self, e: &Expr) -> String {
        if crate::ir::is_tensor_op(e) {
            return self.tensor_op_value(e);
        }
        match &e.kind {
            // The synthetic left operand of a compound assignment `x op= v`.
            ExprKind::Var(name) if name.is_empty() => self.self_leaf.clone().expect("compound destination"),
            ExprKind::Var(name) => super::var_name(name),
            ExprKind::Field(base, f) => format!("{}.{}", self.expr(base), super::field_name(f)),
            ExprKind::Unary(crate::ast::UnOp::Deref, inner) => format!("(*{})", self.expr(inner)),
            ExprKind::Index(base, args) => self.slice(base, args, e),
            ExprKind::Call(name, args) => match name.as_str() {
                "transpose" => format!("c2rt::transpose(c2rt::view({}))", self.expr(&args[0])),
                "zeros" | "full" => {
                    let (elem, rank, _, _) = tensor_parts(e.ty());
                    let ct = cpp_type(elem);
                    let (fill, dims) = if name == "full" {
                        (self.expr(&args[0]), &args[1..])
                    } else {
                        (format!("static_cast<{ct}>(0)"), &args[..])
                    };
                    let dims: Vec<String> = dims.iter().map(|d| self.expr(d)).collect();
                    format!("c2rt::full<{ct}, {rank}>({fill}, {{{}}})", dims.join(", "))
                }
                // A user function returning a tensor: an ordinary call.
                _ => self.call(name, args, e),
            },
            _ => unreachable!("unexpected tensor expression {:?}", e.kind),
        }
    }

    fn slice(&mut self, base: &Expr, args: &[IndexArg], e: &Expr) -> String {
        let b = self.expr(base);
        let rank_in = args.len();
        let rank_out = tensor_parts(e.ty()).1;
        let mut spec = Vec::new();
        for a in args {
            match a {
                IndexArg::At(x) => spec.extend([0.to_string(), self.expr(x), "0".into()]),
                IndexArg::Full => spec.extend(["1".to_string(), "0".into(), "-1".into()]),
                IndexArg::Range(lo, hi) => {
                    let lo = lo.as_ref().map(|x| self.expr(x)).unwrap_or_else(|| "0".into());
                    let hi = hi.as_ref().map(|x| self.expr(x)).unwrap_or_else(|| "-1".into());
                    spec.extend(["1".to_string(), lo, hi]);
                }
            }
        }
        let spec: Vec<String> = spec.into_iter().map(|s| format!("static_cast<c2rt::i64>({s})")).collect();
        format!(
            "c2rt::slice<{rank_out}>(c2rt::view({b}), c2rt::Spec<{rank_in}>{{{{{}}}}}, {})",
            spec.join(", "),
            self.loc(e.span)
        )
    }

    /// Code producing a value of C++ type `cpp_type(target)` from `e` (moves, copies and
    /// storage conversions for tensors; `std::move` for owned values).
    pub(super) fn convert(&mut self, e: &Expr, target: Type) -> String {
        let src = e.ty();
        let code = self.expr(e);
        let is_var = matches!(e.kind, ExprKind::Var(_));
        if !target.is_tensor() {
            return if is_var && self.move_only(src) { format!("std::move({code})") } else { code };
        }
        let (_, _, tdims, tst) = tensor_parts(target);
        let (_, _, sdims, sst) = tensor_parts(src);
        let loc = self.loc(e.span);
        match tst {
            Storage::View => format!("c2rt::view({code})"),
            Storage::Inline if sst == Storage::Inline => code,
            Storage::Inline => format!("c2rt::to_fixed<{}>({code}, {loc})", cpp_type(target)),
            Storage::Heap => {
                let value = if sst == Storage::Heap && is_var {
                    format!("std::move({code})")
                } else if sst == Storage::Heap && !crate::ir::is_place(e) {
                    code
                } else {
                    format!("c2rt::to_heap({code})")
                };
                // Declared sizes that the source type does not guarantee are checked.
                let unchecked = tdims.iter().zip(&sdims).any(|(t, s)| matches!((t, s), (Dim::Fixed(_), Dim::Dyn)));
                if unchecked {
                    let want: Vec<String> = tdims
                        .iter()
                        .map(|d| match d {
                            Dim::Fixed(n) => n.to_string(),
                            Dim::Dyn => "-1".into(),
                        })
                        .collect();
                    format!("c2rt::checked({value}, {{{}}}, {loc})", want.join(", "))
                } else {
                    value
                }
            }
        }
    }

    fn move_only(&self, t: Type) -> bool {
        match t.as_tensor() {
            Some((_, _, st)) => st == Storage::Heap,
            None if t.as_device().is_some() => true,
            None => match t.as_struct() {
                Some(n) => self.structs[&n].iter().any(|(_, f)| self.move_only(*f)),
                None => false,
            },
        }
    }

    /// `dest = value` / `dest op= value` for a tensor destination (written in place).
    /// `root` is the variable at the root of the destination place (for overlap checks).
    pub(super) fn store_tensor(&mut self, dest: &str, dest_ty: Type, op: Option<BinOp>, value: &Expr, span: Span, root: &str) {
        let (elem, rank, dims, _) = tensor_parts(dest_ty);
        let overlaps = mentions(value, root);
        if let Some(op) = op {
            // `x op= v` is `x = x op v`; computed in place (element reads and writes of `x`
            // match 1:1) unless `v` itself reads `x`.
            let synth_ty = Type::tensor(elem, dims, Storage::Heap);
            let me = Expr { kind: ExprKind::Var(String::new()), span, ty: Some(dest_ty) };
            let bin = Expr { kind: ExprKind::Binary(op, Box::new(me), Box::new(value.clone())), span, ty: Some(synth_ty) };
            self.self_leaf = Some(dest.to_string());
            if overlaps {
                let tmp = self.tensor_op_value(&bin);
                let loc = self.loc(span);
                self.line(&format!(
                    "{{ auto c2_s = {tmp}; c2rt::copy(c2rt::view({dest}), c2rt::bcast<{rank}>(c2rt::view(c2_s), c2rt::view({dest}).n, {loc})); }}"
                ));
            } else {
                self.emit_tensor_op(&bin, dest);
            }
            self.self_leaf = None;
            return;
        }
        let loc = self.loc(span);
        if value.ty() == elem {
            let v = self.expr(value);
            self.line(&format!("c2rt::fill(c2rt::view({dest}), static_cast<{}>({v}));", cpp_type(elem)));
            return;
        }
        let same_rank = tensor_parts(value.ty()).1 == rank;
        if crate::ir::is_tensor_op(value) && !overlaps && same_rank {
            self.emit_tensor_op(value, dest);
            return;
        }
        // Plain copy (with broadcasting); through a temporary if the source may overlap.
        let src = self.expr(value);
        let src = if overlaps && !crate::ir::is_tensor_op(value) { format!("c2rt::to_heap({src})") } else { src };
        self.line(&format!(
            "{{ auto c2_d = c2rt::view({dest}); auto&& c2_s = {src}; c2rt::copy(c2_d, c2rt::bcast<{rank}>(c2rt::view(c2_s), c2_d.n, {loc})); }}"
        ));
    }
}

/// Does `e` read variable `name` (anywhere)?
pub fn mentions(e: &Expr, name: &str) -> bool {
    match &e.kind {
        ExprKind::Var(n) => n == name,
        ExprKind::Field(b, _) | ExprKind::Unary(_, b) | ExprKind::Cast(b, _) => mentions(b, name),
        ExprKind::Index(b, args) => {
            mentions(b, name)
                || args.iter().any(|a| match a {
                    IndexArg::At(x) => mentions(x, name),
                    IndexArg::Range(lo, hi) => lo.iter().chain(hi.iter()).any(|x| mentions(x, name)),
                    IndexArg::Full => false,
                })
        }
        ExprKind::Binary(_, l, r) => mentions(l, name) || mentions(r, name),
        ExprKind::Call(_, args) | ExprKind::ArrayLit(args) => args.iter().any(|a| mentions(a, name)),
        ExprKind::StructLit(_, fs) => fs.iter().any(|(_, x)| mentions(x, name)),
        _ => false,
    }
}

/// The variable at the root of a place expression (`x` in `x.w[0..2, :]`).
pub fn root_var(e: &Expr) -> String {
    match &e.kind {
        ExprKind::Var(n) => n.clone(),
        ExprKind::Field(b, _) | ExprKind::Index(b, _) => root_var(b),
        _ => String::new(),
    }
}
