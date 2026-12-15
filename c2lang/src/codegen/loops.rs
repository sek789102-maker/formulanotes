//! Lowering of `for`, `simd for` and `parallel for`.
//!
//! - `for` → canonical C++ `for` with the bound evaluated once.
//! - `simd for` → `#pragma omp simd [reduction(...)]` (needs only `-fopenmp-simd`,
//!   no OpenMP runtime; supported by GCC and Clang).
//! - `parallel for` → `#pragma omp parallel for schedule(static) [reduction(...)]` when
//!   compiled with OpenMP (`_OPENMP`), otherwise a static partition over `std::thread`s
//!   from the C// runtime with deterministic per-chunk reduction partials. Both paths are
//!   emitted; the preprocessor picks one.

use super::expr::expr_to_cpp;
use super::{cpp_type, var_name, Gen};
use crate::ast::{BinOp, ForLoop, LoopMode};

impl Gen {
    pub(super) fn for_loop(&mut self, l: &ForLoop) {
        let ty = cpp_type(l.var_ty.expect("loop type resolved by sema"));
        let var = var_name(&l.var);
        let lo = self.fresh("lo");
        let hi = self.fresh("hi");
        self.line("{");
        self.indent += 1;
        let start = expr_to_cpp(&l.start, &self.shapes);
        let end = expr_to_cpp(&l.end, &self.shapes);
        self.line(&format!("const {ty} {lo} = {start};"));
        self.line(&format!("const {ty} {hi} = {end};"));
        match l.mode {
            LoopMode::Seq => self.loop_body(&format!("for ({ty} {var} = {lo}; {var} < {hi}; ++{var})"), l),
            LoopMode::Simd => {
                self.pragma(&format!("omp simd{}", reduction_clause(l)));
                self.loop_body(&format!("for ({ty} {var} = {lo}; {var} < {hi}; ++{var})"), l);
            }
            LoopMode::Parallel => self.parallel(l, &ty, &var, &lo, &hi),
        }
        self.indent -= 1;
        self.line("}");
    }

    fn parallel(&mut self, l: &ForLoop, ty: &str, var: &str, lo: &str, hi: &str) {
        let header = format!("for ({ty} {var} = {lo}; {var} < {hi}; ++{var})");
        self.raw("#if defined(_OPENMP)");
        self.pragma(&format!("omp parallel for schedule(static){}", reduction_clause(l)));
        self.loop_body(&header, l);
        self.raw("#else");

        // Portable fallback: one contiguous chunk per hardware thread.
        let n = self.fresh("chunks");
        self.line(&format!("const unsigned {n} = c2rt::chunk_count({lo}, {hi});"));
        // Per reduction: (shared C++ name, partials buffer, private accumulator, operator).
        let reds: Vec<(String, String, String, BinOp)> = l
            .reduce
            .iter()
            .map(|r| (var_name(&r.name), self.fresh("part"), self.fresh("acc"), r.op))
            .collect();
        for (name, part, _, _) in &reds {
            // One slot per chunk, combined in chunk order: results are deterministic.
            self.line(&format!("c2rt::Partials<decltype({name})> {part};"));
        }
        let (k, b, e) = (self.fresh("k"), self.fresh("b"), self.fresh("e"));
        self.line(&format!(
            "c2rt::parallel_chunks({lo}, {hi}, {n}, [&](unsigned {k}, {ty} {b}, {ty} {e}) {{"
        ));
        self.indent += 1;
        for (name, _, acc, op) in &reds {
            let identity = if *op == BinOp::Mul { 1 } else { 0 };
            self.line(&format!("decltype({name}) {acc} = static_cast<decltype({name})>({identity});"));
        }
        let header = format!("for ({ty} {var} = {b}; {var} < {e}; ++{var})");
        if reds.is_empty() {
            self.loop_body(&header, l);
        } else {
            // Rebind the reduction names to the thread-private accumulators for the body.
            self.line("{");
            self.indent += 1;
            for (name, _, acc, _) in &reds {
                self.line(&format!("auto& {name} = {acc};"));
            }
            self.loop_body(&header, l);
            self.indent -= 1;
            self.line("}");
        }
        for (_, part, acc, _) in &reds {
            self.line(&format!("{part}.slot[{k}] = {acc};"));
        }
        self.indent -= 1;
        self.line("});");
        for (name, part, _, op) in &reds {
            let i = self.fresh("i");
            let combine = format!("{name} = static_cast<decltype({name})>({name} {} {part}.slot[{i}]);", op.symbol());
            self.line(&format!("for (unsigned {i} = 0; {i} < {n}; ++{i}) {combine}"));
        }
        self.raw("#endif");
    }

    /// Emits `header { body }` with the body one block deeper.
    fn loop_body(&mut self, header: &str, l: &ForLoop) {
        self.line(&format!("{header} {{"));
        self.indent += 1;
        self.depth += 1;
        self.stmts(&l.body);
        self.depth -= 1;
        self.indent -= 1;
        self.line("}");
    }

    fn pragma(&mut self, text: &str) {
        self.line(&format!("#pragma {text}"));
    }

    /// A preprocessor line at column 0.
    fn raw(&mut self, text: &str) {
        self.out.push_str(text);
        self.out.push('\n');
    }
}

fn reduction_clause(l: &ForLoop) -> String {
    l.reduce
        .iter()
        .map(|r| format!(" reduction({}:{})", r.op.symbol(), var_name(&r.name)))
        .collect()
}
