//! Scalar expressions, element access, calls and builtins. Tensor-valued expressions are
//! delegated to `tensor.rs` / `kernels.rs`.

use super::types::{cpp_type, fixed, float_literal, int_literal, math_call, needs_narrowing, tensor_parts};
use super::{field_name, fn_name, var_name, Gen};
use crate::ast::{Expr, ExprKind, IndexArg, UnOp};
use crate::types::{Storage, Type};

impl Gen<'_> {
    /// C++ code for any expression (tensor values included).
    pub(super) fn expr(&mut self, e: &Expr) -> String {
        if e.ty.is_some_and(|t| t.is_tensor()) {
            return self.tensor_code(e);
        }
        let t = e.ty.unwrap_or(Type::VOID);
        match &e.kind {
            ExprKind::Int(v) => int_literal(*v, t),
            ExprKind::Float(v) => float_literal(*v, t),
            ExprKind::Bool(b) => b.to_string(),
            ExprKind::Str(s) => format!("std::string_view({}, {})", super::c_string(s), s.len()),
            ExprKind::Var(name) => var_name(name),
            ExprKind::Field(base, f) => format!("{}.{}", self.expr(base), field_name(f)),
            ExprKind::Index(base, args) => self.index(base, args, e),
            ExprKind::Call(name, args) => self.call(name, args, e),
            ExprKind::StructLit(name, fields) => self.struct_lit(name, fields),
            ExprKind::ArrayLit(_) => unreachable!("array literals only initialize tensors"),
            ExprKind::Unary(op, inner) => self.unary(*op, inner, t),
            ExprKind::Binary(op, l, r) => {
                let (a, b) = (self.expr(l), self.expr(r));
                if *op == crate::ast::BinOp::Rem && t.is_float() {
                    return if t.is_half() {
                        format!("static_cast<{}>(std::fmod(static_cast<float>({a}), static_cast<float>({b})))", cpp_type(t))
                    } else {
                        format!("std::fmod({a}, {b})")
                    };
                }
                let code = format!("({a} {} {b})", op.symbol());
                if needs_narrowing(t) && !op.is_comparison() {
                    format!("static_cast<{}>{code}", cpp_type(t))
                } else {
                    code
                }
            }
            ExprKind::Cast(inner, _) => {
                let code = self.expr(inner);
                let from = inner.ty();
                if from.as_ptr().is_some() || t.as_ptr().is_some() {
                    format!("(({})({code}))", cpp_type(t))
                } else {
                    format!("static_cast<{}>({code})", cpp_type(t))
                }
            }
        }
    }

    fn unary(&mut self, op: UnOp, inner: &Expr, t: Type) -> String {
        if let (UnOp::Neg, ExprKind::Int(v)) = (op, &inner.kind) {
            if t == Type::I64 && *v == 1u64 << 63 {
                return "INT64_MIN".into();
            }
        }
        let code = self.expr(inner);
        match op {
            UnOp::Neg if needs_narrowing(t) => format!("static_cast<{}>(-{code})", cpp_type(t)),
            UnOp::Neg => format!("(-{code})"),
            UnOp::Not => format!("(!{code})"),
            UnOp::BitNot => format!("static_cast<{}>(~{code})", cpp_type(t)),
            UnOp::Addr => format!("(&{code})"),
            UnOp::Deref => format!("(*{code})"),
        }
    }

    /// Element access: pointers, device buffers (in kernels), vector lanes, tensor
    /// elements. Slices are views and handled by `tensor_code`.
    fn index(&mut self, base: &Expr, args: &[IndexArg], e: &Expr) -> String {
        let bt = base.ty();
        let b = self.expr(base);
        let at = |g: &mut Self, i: usize| match &args[i] {
            IndexArg::At(x) => g.expr(x),
            _ => unreachable!("element access uses plain indices"),
        };
        if bt.as_ptr().is_some() || bt.as_device().is_some() || bt.as_vec().is_some() {
            let i = at(self, 0);
            return format!("{b}[{i}]");
        }
        let (_, rank, dims, storage) = tensor_parts(bt);
        let loc = self.loc(e.span);
        let mut idx: Vec<String> = (0..rank).map(|i| at(self, i)).collect();
        let place = crate::ir::is_place(base);
        // Non-place bases (e.g. call results) are viewed through a temporary.
        let (b, storage) = if place { (b, storage) } else { ("c2_tv".to_string(), Storage::View) };
        if self.opts.debug {
            for (k, ix) in idx.iter_mut().enumerate() {
                let n = match storage {
                    Storage::Inline => fixed(dims[k]).to_string(),
                    _ => format!("{b}.n[{k}]"),
                };
                *ix = format!("c2rt::check_index({ix}, {n}, {loc})");
            }
        }
        let flat = match storage {
            Storage::Inline => {
                let mut terms = Vec::new();
                for (k, ix) in idx.iter().enumerate() {
                    let stride: u64 = dims[k + 1..].iter().map(|d| fixed(*d)).product();
                    terms.push(if stride == 1 { format!("({ix})") } else { format!("({ix}) * {stride}") });
                }
                terms.join(" + ")
            }
            Storage::Heap => {
                let mut acc = format!("({})", idx[0]);
                for (k, ix) in idx.iter().enumerate().skip(1) {
                    acc = format!("({acc} * {b}.n[{k}] + ({ix}))");
                }
                acc
            }
            Storage::View => {
                let terms: Vec<String> = idx.iter().enumerate().map(|(k, ix)| format!("({ix}) * {b}.s[{k}]")).collect();
                terms.join(" + ")
            }
        };
        if place {
            format!("{b}.d[{flat}]")
        } else {
            let code = self.expr(base);
            format!("([&](const auto& c2_tb) {{ auto c2_tv = c2rt::view(c2_tb); return c2_tv.d[{flat}]; }}({code}))")
        }
    }

    fn struct_lit(&mut self, name: &str, fields: &[(String, Expr)]) -> String {
        let decl = self.structs[name].clone();
        let mut parts = Vec::new();
        for (fname, fty) in &decl {
            let code = match fields.iter().find(|(n, _)| n == fname) {
                Some((_, v)) => self.convert(v, *fty),
                None => format!("{}{{}}", cpp_type(*fty)),
            };
            parts.push(code);
        }
        format!("{}{{{}}}", super::struct_name(name), parts.join(", "))
    }

    pub(super) fn call(&mut self, name: &str, args: &[Expr], e: &Expr) -> String {
        if let Some(sig) = self.sigs.get(name).cloned() {
            let mut codes = Vec::new();
            for (a, &p) in args.iter().zip(&sig.params) {
                codes.push(if sig.is_extern {
                    let c = self.expr(a);
                    if p == Type::STR {
                        format!("({c}).data()")
                    } else {
                        c
                    }
                } else if let Some((inner, _)) = p.as_ref() {
                    let c = self.expr(a);
                    if inner.is_tensor() {
                        format!("c2rt::view({c})")
                    } else {
                        c
                    }
                } else {
                    self.convert(a, p)
                });
            }
            let f = if sig.is_extern { format!("c2x_{name}") } else { fn_name(name) };
            return format!("{f}({})", codes.join(", "));
        }
        let t = e.ty();
        let loc = self.loc(e.span);
        let mut a: Vec<String> = Vec::new();
        let mut arg = |g: &mut Self, i: usize| -> String {
            while a.len() <= i {
                let k = a.len();
                let c = g.expr(&args[k]);
                a.push(c);
            }
            a[i].clone()
        };
        let kctx = |field: &str, cuda: &str, g: &Self| -> String {
            if g.opts.cuda {
                cuda.to_string()
            } else {
                format!("c2_k.{field}")
            }
        };
        match name {
            "now" => "c2rt::now()".into(),
            "threads" => "c2rt::threads()".into(),
            "exit" => format!("std::exit({})", arg(self, 0)),
            "cstr" => format!("reinterpret_cast<std::uint8_t*>(const_cast<char*>(({}).data()))", arg(self, 0)),
            "mmio_sim" => format!("c2rt::mmio_sim({})", arg(self, 0)),
            "abs" => format!("c2rt::abs_v({})", arg(self, 0)),
            "min" | "max" => format!("c2rt::{name}_v({}, {})", arg(self, 0), arg(self, 1)),
            "fma" => {
                let (x, y, z) = (arg(self, 0), arg(self, 1), arg(self, 2));
                match t {
                    Type::F64 | Type::F32 => format!("std::fma({x}, {y}, {z})"),
                    t if t.is_half() => format!(
                        "static_cast<{}>(std::fma(static_cast<float>({x}), static_cast<float>({y}), static_cast<float>({z})))",
                        cpp_type(t)
                    ),
                    _ => format!("({x} * {y} + {z})"),
                }
            }
            "atomic_load" => format!("{}.load()", arg(self, 0)),
            "atomic_store" => format!("{}.store({})", arg(self, 0), arg(self, 1)),
            "atomic_add" => format!("{}.fetch_add({})", arg(self, 0), arg(self, 1)),
            "atomic_sub" => format!("{}.fetch_sub({})", arg(self, 0), arg(self, 1)),
            "atomic_cas" => format!("c2rt::cas({}, {}, {})", arg(self, 0), arg(self, 1), arg(self, 2)),
            "global_id" => {
                let cuda = "(static_cast<std::int64_t>(blockIdx.x) * blockDim.x + threadIdx.x)";
                if self.opts.cuda {
                    cuda.into()
                } else {
                    "(c2_k.block * c2_k.bdim + c2_k.thread)".into()
                }
            }
            "thread_id" => kctx("thread", "static_cast<std::int64_t>(threadIdx.x)", self),
            "block_id" => kctx("block", "static_cast<std::int64_t>(blockIdx.x)", self),
            "block_dim" => kctx("bdim", "static_cast<std::int64_t>(blockDim.x)", self),
            "grid_dim" => kctx("gdim", "static_cast<std::int64_t>(gridDim.x)", self),
            "device_alloc" => format!("{}({})", cpp_type(t), arg(self, 0)),
            "to_device" => format!("c2rt::to_device({}, {}, {loc})", arg(self, 0), arg(self, 1)),
            "to_host" => format!("c2rt::to_host({}, {}, {loc})", arg(self, 0), arg(self, 1)),
            "shape" => format!("c2rt::dim({}, {})", arg(self, 0), arg(self, 1)),
            "sum" => format!("c2rt::sum_all<{}>(c2rt::view({}))", cpp_type(t), arg(self, 0)),
            "save" | "load" => format!("c2rt::{name}({}, {})", arg(self, 0), arg(self, 1)),
            "vload" => format!("c2rt::vload<{}>(({}).d + ({}))", cpp_type(t), arg(self, 0), arg(self, 1)),
            "vstore" => format!("c2rt::vstore(({}).d + ({}), {})", arg(self, 0), arg(self, 1), arg(self, 2)),
            "splat" => format!("({}{{}} + {})", cpp_type(t), arg(self, 0)),
            "hsum" => format!("c2rt::hsum<{}>({})", cpp_type(t), arg(self, 0)),
            _ if crate::sema::UNARY_MATH.contains(&name) => {
                let x = arg(self, 0);
                math_call(name, t, &x)
            }
            _ => unreachable!("unknown builtin `{name}` passed sema"),
        }
    }
}
