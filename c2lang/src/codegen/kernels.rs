//! Emission of fused tensor kernels (an `ir::Plan`) as C++: elementwise loop nests on the
//! thread pool, GEMM calls with inlined epilogues, and row operators.

use super::types::{cpp_type, gemm_acc, math_call, needs_narrowing, tensor_parts};
use super::Gen;
use crate::ast::Expr;
use crate::ir::{self, Graph, Kernel, Node, NodeId};

/// Naming context of one emitted plan (all names share the prefix `p`).
struct Ctx<'g, 'a> {
    g: &'g Graph<'a>,
    p: String,
    loc: String,
}

impl Ctx<'_, '_> {
    fn view(&self, n: NodeId) -> String {
        match self.g.nodes[n].0 {
            Node::Leaf(i) => format!("c2rt::view({}l{i})", self.p),
            _ => format!("c2rt::view({}t{n})", self.p),
        }
    }

    fn elem(&self, n: NodeId) -> crate::types::Type {
        let t = self.g.ty(n);
        t.as_tensor().map(|t| t.0).unwrap_or(t)
    }

    /// The scalar expression computing element `c2_j` of elementwise node `n`.
    fn ew(&self, n: NodeId, mm: Option<NodeId>) -> String {
        let p = &self.p;
        if Some(n) == mm {
            return format!("static_cast<{}>(c2_c[c2_j])", cpp_type(self.elem(n)));
        }
        let t = self.elem(n);
        let narrow = |code: String| {
            if needs_narrowing(t) {
                format!("static_cast<{}>{code}", cpp_type(t))
            } else {
                code
            }
        };
        match &self.g.nodes[n].0 {
            Node::Scalar(i) => format!("{p}s{i}"),
            Node::Neg(a) => narrow(format!("(-{})", self.ew(*a, mm))),
            Node::Math(f, a) => math_call(f, t, &self.ew(*a, mm)),
            Node::Binary(op, a, b) => narrow(format!("({} {} {})", self.ew(*a, mm), op.symbol(), self.ew(*b, mm))),
            Node::Cast(to, a) => format!("static_cast<{}>({})", cpp_type(*to), self.ew(*a, mm)),
            _ => format!("{p}pv{n}[c2_j * {p}q{n}]"),
        }
    }

    /// Tensor inputs of the elementwise region rooted at `root` (excluding `mm`).
    fn inputs(&self, root: NodeId, mm: Option<NodeId>) -> Vec<NodeId> {
        let mut v = Vec::new();
        ir::fuse::region_inputs(self.g, root, &mut v);
        if !self.g.nodes[root].0.is_elementwise() {
            v = vec![root];
        }
        v.into_iter().filter(|&n| Some(n) != mm && !matches!(self.g.nodes[n].0, Node::Scalar(_))).collect()
    }
}

impl Gen<'_> {
    /// A computed tensor as a C++ prvalue (`Heap`): the plan runs inside a lambda.
    pub(super) fn tensor_op_value(&mut self, e: &Expr) -> String {
        let ty = cpp_type(e.ty());
        let indent = self.indent;
        let body = self.capture(|g| {
            g.indent = indent + 1;
            let r = g.emit_plan(e, None);
            g.line(&format!("return {r};"));
        });
        self.indent = indent;
        let pad = "    ".repeat(indent);
        format!("[&]() -> {ty} {{\n{body}{pad}}}()")
    }

    /// Runs the plan of `e`, writing the result into the tensor `dest`.
    pub(super) fn emit_tensor_op(&mut self, e: &Expr, dest: &str) {
        self.line("{");
        self.indent += 1;
        self.emit_plan(e, Some(dest));
        self.indent -= 1;
        self.line("}");
    }

    /// Emits all kernels of `e`'s plan; returns the variable holding the result (when no
    /// destination is given).
    fn emit_plan(&mut self, e: &Expr, dest: Option<&str>) -> String {
        let g = ir::lower(e);
        let plan = ir::fuse(&g);
        let cx = Ctx { g: &g, p: self.fresh("p"), loc: self.loc(e.span) };
        if self.opts.line_directives {
            let text = format!("// fused: {} kernel(s)", plan.kernels.len());
            self.line(&text);
        }
        for (i, leaf) in g.leaves.iter().enumerate() {
            let code = self.expr(leaf);
            if leaf.ty().is_tensor() {
                self.line(&format!("auto&& {}l{i} = {code};", cx.p));
            } else {
                self.line(&format!("const auto {}s{i} = {code};", cx.p));
            }
        }
        for (k, kernel) in plan.kernels.iter().enumerate() {
            let dest = if k + 1 == plan.kernels.len() { dest } else { None };
            match kernel {
                Kernel::Elementwise { root } => self.elementwise(&cx, *root, dest),
                Kernel::Gemm { mm, epilogue } => self.gemm(&cx, *mm, *epilogue, dest),
                Kernel::Row(n) => self.row_op(&cx, *n, dest),
            }
        }
        format!("{}t{}", cx.p, g.root)
    }

    /// Declares the output view `{p}o{n}`: the destination, or a new heap tensor `{p}t{n}`
    /// whose shape is given by `shape` (a C++ `i64[R]` expression).
    fn output(&mut self, cx: &Ctx, n: NodeId, dest: Option<&str>, shape: &str, check: bool) {
        let (elem, rank, _, _) = tensor_parts(cx.g.ty(n));
        let p = &cx.p;
        match dest {
            Some(d) => {
                self.line(&format!("auto {p}o{n} = c2rt::view({d});"));
                if check {
                    self.line(&format!("c2rt::check_dims({p}o{n}.n, {shape}, {});", cx.loc));
                }
            }
            None => {
                self.line(&format!("c2rt::Heap<{}, {rank}> {p}t{n}({shape});", cpp_type(elem)));
                self.line(&format!("auto {p}o{n} = c2rt::view({p}t{n});"));
            }
        }
    }

    fn elementwise(&mut self, cx: &Ctx, root: NodeId, dest: Option<&str>) {
        let rank = tensor_parts(cx.g.ty(root)).1;
        let p = cx.p.clone();
        let inputs = cx.inputs(root, None);
        let sh = format!("{p}sh{root}");
        self.line(&format!("c2rt::i64 {sh}[{rank}] = {{{}}};", vec!["1"; rank].join(", ")));
        for &n in &inputs {
            self.line(&format!("c2rt::bshape({sh}, {}.n, {});", cx.view(n), cx.loc));
        }
        self.output(cx, root, dest, &sh, false);
        let o = format!("{p}o{root}");
        for &n in &inputs {
            self.line(&format!("auto {p}v{n} = c2rt::bcast<{rank}>({}, {o}.n, {});", cx.view(n), cx.loc));
        }
        let expr = cx.ew(root, None);
        let grain = if rank == 1 { 4096 } else { 1 };
        self.line(&format!("auto {p}body{root} = [&](c2rt::i64 c2_lo, c2rt::i64 c2_hi) {{"));
        self.indent += 1;
        let mut offs_o = String::new();
        let mut offs: Vec<String> = vec![String::new(); inputs.len()];
        for k in 0..rank - 1 {
            let (lo, hi) = if k == 0 { ("c2_lo".to_string(), "c2_hi".to_string()) } else { ("0".into(), format!("{o}.n[{k}]")) };
            self.line(&format!("for (c2rt::i64 c2_i{k} = {lo}; c2_i{k} < {hi}; ++c2_i{k})"));
            offs_o += &format!(" + c2_i{k} * {o}.s[{k}]");
            for (s, &n) in offs.iter_mut().zip(&inputs) {
                *s += &format!(" + c2_i{k} * {p}v{n}.s[{k}]");
            }
        }
        self.line("{");
        self.indent += 1;
        let last = rank - 1;
        self.line(&format!("auto* {p}po = {o}.d{offs_o};"));
        self.line(&format!("const c2rt::i64 {p}qo = {o}.s[{last}];"));
        for (s, &n) in offs.iter().zip(&inputs) {
            self.line(&format!("auto* {p}pv{n} = {p}v{n}.d{s};"));
            self.line(&format!("const c2rt::i64 {p}q{n} = {p}v{n}.s[{last}];"));
        }
        let (jlo, jhi) = if rank == 1 { ("c2_lo".to_string(), "c2_hi".to_string()) } else { ("0".into(), format!("{o}.n[{last}]")) };
        self.line("#pragma GCC ivdep");
        self.line(&format!("for (c2rt::i64 c2_j = {jlo}; c2_j < {jhi}; ++c2_j) {p}po[c2_j * {p}qo] = {expr};"));
        self.indent -= 1;
        self.line("}");
        self.indent -= 1;
        self.line("};");
        self.line(&format!(
            "if (c2rt::numel({o}) >= 32768) c2rt::parallel_range({o}.n[0], {grain}, {p}body{root}); else {p}body{root}(0, {o}.n[0]);"
        ));
    }

    fn gemm(&mut self, cx: &Ctx, mm: NodeId, epi: NodeId, dest: Option<&str>) {
        let Node::MatMul(a, b) = cx.g.nodes[mm].0 else { unreachable!() };
        let p = cx.p.clone();
        let acc = gemm_acc(cx.elem(a));
        self.line(&format!("auto {p}a{mm} = {};", cx.view(a)));
        self.line(&format!("auto {p}b{mm} = {};", cx.view(b)));
        let shape = format!("{{{p}a{mm}.n[0], {p}b{mm}.n[1]}}");
        let sh = format!("{p}sh{epi}");
        self.line(&format!("const c2rt::i64 {sh}[2] = {shape};"));
        self.output(cx, epi, dest, &sh, true);
        let o = format!("{p}o{epi}");
        let inputs = if epi == mm { vec![] } else { cx.inputs(epi, Some(mm)) };
        for &n in &inputs {
            self.line(&format!("auto {p}v{n} = c2rt::bcast<2>({}, {o}.n, {});", cx.view(n), cx.loc));
        }
        let expr = cx.ew(epi, Some(mm));
        self.line(&format!(
            "c2rt::gemm<{acc}>({p}a{mm}, {p}b{mm}, [&](c2rt::i64 c2_i, c2rt::i64 c2_j0, const {acc}* c2_c, c2rt::i64 c2_w) {{"
        ));
        self.indent += 1;
        self.line(&format!("auto* {p}po = {o}.d + c2_i * {o}.s[0] + c2_j0 * {o}.s[1];"));
        self.line(&format!("const c2rt::i64 {p}qo = {o}.s[1];"));
        for &n in &inputs {
            self.line(&format!("auto* {p}pv{n} = {p}v{n}.d + c2_i * {p}v{n}.s[0] + c2_j0 * {p}v{n}.s[1];"));
            self.line(&format!("const c2rt::i64 {p}q{n} = {p}v{n}.s[1];"));
        }
        self.line("#pragma GCC ivdep");
        self.line(&format!("for (c2rt::i64 c2_j = 0; c2_j < c2_w; ++c2_j) {p}po[c2_j * {p}qo] = {expr};"));
        self.indent -= 1;
        self.line(&format!("}}, {});", cx.loc));
    }

    fn row_op(&mut self, cx: &Ctx, n: NodeId, dest: Option<&str>) {
        let p = cx.p.clone();
        let (elem, rank, _, _) = tensor_parts(cx.g.ty(n));
        let et = cpp_type(elem);
        match cx.g.nodes[n].0.clone() {
            Node::Softmax(x) => {
                let sh = format!("{p}sh{n}");
                self.line(&format!("auto {p}x{n} = {};", cx.view(x)));
                self.line(&format!("const auto& {sh} = {p}x{n}.n;"));
                self.output(cx, n, dest, &sh, true);
                self.line(&format!("c2rt::softmax({p}x{n}, {p}o{n});"));
            }
            Node::LayerNorm(x, gm, bt, eps) => {
                let sh = format!("{p}sh{n}");
                self.line(&format!("auto {p}x{n} = {};", cx.view(x)));
                self.line(&format!("const auto& {sh} = {p}x{n}.n;"));
                self.output(cx, n, dest, &sh, true);
                let eps = match eps.map(|e| cx.g.nodes[e].0.clone()) {
                    Some(Node::Scalar(i)) => format!("static_cast<float>({p}s{i})"),
                    _ => "1e-5f".into(),
                };
                let (gv, bv) = (cx.view(gm), cx.view(bt));
                self.line(&format!("c2rt::layernorm({p}x{n}, {gv}, {bv}, {eps}, {p}o{n}, {});", cx.loc));
            }
            node => {
                let code = match node {
                    Node::SumAxis(x, axis) => format!("c2rt::sum_axis<{et}>({}, {axis})", cx.view(x)),
                    Node::Transpose(x) => format!("c2rt::to_heap(c2rt::transpose({}))", cx.view(x)),
                    other => unreachable!("not a row op: {other:?}"),
                };
                self.line(&format!("auto {p}t{n} = {code};"));
                if let Some(d) = dest {
                    let loc = &cx.loc;
                    self.line(&format!(
                        "{{ auto c2_d = c2rt::view({d}); c2rt::copy(c2_d, c2rt::bcast<{rank}>(c2rt::view({p}t{n}), c2_d.n, {loc})); }}"
                    ));
                }
            }
        }
    }
}
