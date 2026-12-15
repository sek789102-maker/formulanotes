//! Statements: declarations, assignment, control flow and loops.

use super::expr::{check_arith, expect_type};
use super::{LoopKind, Region, Sema, MAX_STACK_TENSOR_BYTES};
use crate::ast::{BinOp, Expr, ExprKind, ForLoop, LoopMode, Stmt, TypeExpr};
use crate::diagnostics::{err, Result};
use crate::token::Span;
use crate::types::{Storage, Type};

impl Sema {
    pub(super) fn block(&mut self, stmts: &mut [Stmt]) -> Result<()> {
        stmts.iter_mut().try_for_each(|s| self.stmt(s))
    }

    fn scoped_block(&mut self, stmts: &mut [Stmt]) -> Result<()> {
        self.push_scope();
        let r = self.block(stmts);
        self.pop_scope();
        r
    }

    fn stmt(&mut self, stmt: &mut Stmt) -> Result<()> {
        match stmt {
            Stmt::Decl { name, mutable, ty, resolved, init, span } => {
                let t = self.decl(ty.as_ref(), init.as_mut(), *span)?;
                *resolved = Some(t);
                self.declare(name, t, *mutable, false, *span)
            }
            Stmt::Assign { target, op, value, span } => self.assign(target, *op, value, *span),
            Stmt::Expr(e) => {
                if !matches!(e.kind, ExprKind::Call(..)) {
                    return err("this expression has no effect (only calls can be statements)", e.span);
                }
                self.expr(e, None).map(drop)
            }
            Stmt::Print { args, span } => {
                if self.in_kernel() {
                    return err("`print` is not available inside GPU kernels", *span);
                }
                for a in args {
                    let t = self.expr(a, None)?;
                    if !(t.is_value_scalar() || t == Type::STR) {
                        return err(format!("cannot print a value of type `{t}`"), a.span);
                    }
                }
                Ok(())
            }
            Stmt::If { cond, then, els, .. } => {
                self.condition(cond)?;
                let before = self.moved_state();
                self.scoped_block(then)?;
                let after_then = self.moved_state();
                self.restore_moved(&before, false);
                if let Some(els) = els {
                    self.scoped_block(els)?;
                }
                self.restore_moved(&after_then, true);
                Ok(())
            }
            Stmt::While { cond, body, .. } => {
                self.condition(cond)?;
                self.loops.push(LoopKind::Plain);
                let r = self.scoped_block(body);
                self.loops.pop();
                r
            }
            Stmt::For(l) => self.for_loop(l),
            Stmt::Break(span) => match self.loops.last() {
                None => err("`break` outside of a loop", *span),
                Some(LoopKind::Plain) => Ok(()),
                Some(_) => err("cannot `break` out of a `parallel for` / `simd for` loop", *span),
            },
            Stmt::Continue(span) => match self.loops.last() {
                None => err("`continue` outside of a loop", *span),
                Some(_) => Ok(()),
            },
            Stmt::Return(value, span) => self.ret(value.as_mut(), *span),
            Stmt::Block(b, _) => self.scoped_block(b),
            Stmt::Launch { kernel, grid, block, args, span } => self.launch(kernel, grid, block, args, *span),
        }
    }

    fn condition(&mut self, cond: &mut Expr) -> Result<()> {
        let t = self.expr(cond, Some(Type::BOOL))?;
        expect_type(Type::BOOL, t, cond.span)
    }

    fn decl(&mut self, ty: Option<&TypeExpr>, init: Option<&mut Expr>, span: Span) -> Result<Type> {
        let declared = ty.map(|t| self.resolve(t, false)).transpose()?;
        if let Some(t) = declared {
            self.check_stack_size(t, span)?;
        }
        let Some(init) = init else {
            let Some(t) = declared else {
                return err("a declaration needs a type or an initializer", span);
            };
            let zeroable = matches!(t.as_tensor(), Some((_, _, Storage::Inline)))
                || t.as_struct().is_some()
                || t.as_vec().is_some()
                || t.as_atomic().is_some();
            if zeroable {
                return Ok(t);
            }
            if t.is_tensor() {
                return err(format!("`{t}` has a dynamic shape; initialize it, e.g. `= zeros(n, ...)`"), span);
            }
            return err("variables must be initialized (`= value`)", span);
        };
        if let Some(t) = declared {
            if t.is_tensor() {
                return self.tensor_init(t, init);
            }
            if let Some(inner) = t.as_atomic() {
                let v = self.expr(init, Some(inner))?;
                expect_type(inner, v, init.span)?;
                return Ok(t);
            }
        }
        if let ExprKind::ArrayLit(_) = init.kind {
            return err("array literal needs a tensor type, e.g. `let v: tensor<f32, [3]> = [1, 2, 3];`", init.span);
        }
        let actual = self.expr(init, declared)?;
        if actual == Type::VOID {
            return err("this call returns nothing", init.span);
        }
        if let Some(d) = declared {
            expect_type(d, actual, init.span)?;
        }
        self.check_stack_size(actual, span)?;
        if matches!(actual.as_tensor(), Some((_, _, Storage::View))) && !view_of_storage(init) {
            return err("a view of a temporary would dangle; bind the tensor to a variable first", init.span);
        }
        self.consume(init)?;
        Ok(actual)
    }

    fn check_stack_size(&self, t: Type, span: Span) -> Result<()> {
        let Some((elem, dims, Storage::Inline)) = t.as_tensor() else { return Ok(()) };
        let bytes = crate::types::static_len(&dims).and_then(|n| n.checked_mul(elem.scalar_size()?));
        let Some(bytes) = bytes.filter(|b| *b <= 1 << 36) else {
            return err(format!("`{t}` is too large (limit 64 GiB)"), span);
        };
        let on_stack = !self.in_main() || self.block_depth() > 0;
        if on_stack && bytes > MAX_STACK_TENSOR_BYTES {
            let hint = "declare it at top level, or use a dynamic shape (`?`) for heap storage";
            return err(format!("`{t}` ({bytes} bytes) is too large for the stack (limit 256 KiB); {hint}"), span);
        }
        Ok(())
    }

    fn assign(&mut self, target: &mut Expr, op: Option<BinOp>, value: &mut Expr, span: Span) -> Result<()> {
        // `x = value` re-binds a moved-from (non-tensor) variable: check the value first.
        if let (None, ExprKind::Var(name)) = (op, &target.kind) {
            let moved = self.lookup(name).filter(|(b, _)| b.moved && !b.ty.is_tensor()).map(|(b, _)| b.ty);
            if let Some(t) = moved {
                let v = self.expr(value, Some(t))?;
                expect_type(t, v, value.span)?;
                self.consume(value)?;
                let name = name.clone();
                self.lookup_mut(&name).unwrap().moved = false;
                self.place(target, true)?;
                return Ok(());
            }
        }
        let t = self.place(target, true)?;
        if t.as_atomic().is_some() || self.is_pinned(t) {
            return err("atomics are written with `atomic_store` / `atomic_add`", span);
        }
        if t.is_tensor() {
            return self.tensor_assign(t, op, value, span);
        }
        let v = self.expr(value, Some(t))?;
        match op {
            Some(op) if t.as_vec().is_some() => {
                let ok = op.is_arithmetic() && (v == t || Some(v) == t.as_vec().map(|(e, _)| e));
                if !ok {
                    return err(format!("cannot apply `{}=` to `{t}` and `{v}`", op.symbol()), span);
                }
                return Ok(());
            }
            Some(op) => {
                expect_type(t, v, value.span)?;
                if op.is_bitwise() {
                    if !t.is_int() {
                        return err(format!("operator `{}` needs integers, found `{t}`", op.symbol()), span);
                    }
                } else {
                    check_arith(op, t, span)?;
                }
            }
            None => {
                expect_type(t, v, value.span)?;
                self.consume(value)?;
                // Assigning a fresh value revives a moved-from variable.
                if let ExprKind::Var(name) = &target.kind {
                    if let Some(b) = self.lookup_mut(name) {
                        b.moved = false;
                    }
                }
            }
        }
        Ok(())
    }

    fn ret(&mut self, value: Option<&mut Expr>, span: Span) -> Result<()> {
        if !self.regions.is_empty() {
            return err("cannot `return` from inside a `parallel for` / `simd for` loop", span);
        }
        let ret = self.cur_fn.as_ref().map(|f| f.ret).unwrap_or(Type::VOID);
        match value {
            None if ret == Type::VOID => Ok(()),
            None => err(format!("missing return value of type `{ret}`"), span),
            Some(v) if ret == Type::VOID => {
                let what = if self.in_main() { "the main program" } else { "a function without `-> T`" };
                err(format!("{what} cannot return a value"), v.span)
            }
            Some(v) => {
                let t = self.expr(v, Some(ret))?;
                let ok = t == ret || (ret.is_tensor() && t.is_tensor() && self.tensor_fits(ret, t));
                if !ok {
                    return expect_type(ret, t, v.span);
                }
                self.consume(v)
            }
        }
    }

    fn for_loop(&mut self, l: &mut ForLoop) -> Result<()> {
        let ty = self.unify_operands(&mut l.start, &mut l.end, None)?;
        if !ty.is_int() {
            return err(format!("loop bounds must be integers, found `{ty}`"), l.start.span);
        }
        l.var_ty = Some(ty);
        if l.mode != LoopMode::Seq {
            if self.in_kernel() {
                return err("parallel/simd loops are not allowed inside GPU kernels", l.span);
            }
            if l.mode == LoopMode::Parallel && !self.regions.is_empty() {
                return err("`parallel for` cannot be nested inside another `parallel for` or `simd for`", l.span);
            }
            if self.regions.iter().any(|r| r.mode == LoopMode::Simd) {
                return err("`simd for` loops cannot be nested", l.span);
            }
            for r in &l.reduce {
                let Some((b, scope)) = self.lookup(&r.name) else {
                    return err(format!("undeclared variable `{}`", r.name), r.span);
                };
                if !b.mutable || !b.ty.is_numeric() {
                    return err(
                        format!("reduction variable `{}` must be a numeric `var`, found `{}`", r.name, b.ty),
                        r.span,
                    );
                }
                self.check_shared_write(&r.name, scope, r.span)?;
            }
        } else if let Some(r) = l.reduce.first() {
            return err("`reduce` is only allowed on `parallel for` and `simd for`", r.span);
        }

        self.push_scope();
        let kind = match l.mode {
            LoopMode::Seq => LoopKind::Plain,
            LoopMode::Parallel => LoopKind::Parallel,
            LoopMode::Simd => LoopKind::Simd,
        };
        self.loops.push(kind);
        if l.mode != LoopMode::Seq {
            let reduce = l.reduce.iter().map(|r| r.name.clone()).collect();
            self.regions.push(Region { mode: l.mode, floor: self.scopes.len() - 1, reduce });
        }
        let result = self.declare(&l.var, ty, false, false, l.span).and_then(|_| self.block(&mut l.body));
        if l.mode != LoopMode::Seq {
            self.regions.pop();
        }
        self.loops.pop();
        self.pop_scope();
        result
    }

    /// Rejects writes to a scalar shared across iterations of an enclosing parallel loop.
    pub(super) fn check_shared_write(&self, name: &str, scope: usize, span: Span) -> Result<()> {
        for region in &self.regions {
            if scope < region.floor && !region.reduce.iter().any(|r| r == name) {
                let kind = if region.mode == LoopMode::Parallel { "parallel" } else { "simd" };
                return err(
                    format!(
                        "data race: `{name}` is shared by all iterations of this `{kind} for`; \
                         add `reduce(+: {name})` to the loop or declare it inside the loop"
                    ),
                    span,
                );
            }
        }
        Ok(())
    }
}


/// True if a view expression ultimately refers to named storage (not a temporary).
pub(super) fn view_of_storage(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Var(_) | ExprKind::Unary(crate::ast::UnOp::Deref, _) => true,
        ExprKind::Field(b, _) | ExprKind::Index(b, _) => view_of_storage(b),
        ExprKind::Call(name, args) if name == "transpose" => view_of_storage(&args[0]),
        _ => false,
    }
}
