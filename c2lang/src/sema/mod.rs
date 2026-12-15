//! Semantic analysis: name resolution, static type inference/checking, mutability and
//! data-race checks for parallel/SIMD loops.
//!
//! Annotates every `Expr` with its type (`Expr::ty`). Rules for v0.2:
//! - No implicit conversions between typed values; use `expr as T`.
//! - Untyped numeric literals adopt the type their context expects
//!   (integer literals default to `i64`, float literals to `f64`).
//! - `let` bindings are immutable; only `var` bindings may be assigned.
//! - Blocks open a scope; shadowing a visible name is an error.
//! - Inside `parallel for` / `simd for`, a scalar declared outside the loop may only be
//!   written if it is listed in `reduce(...)`. Tensor elements may be written freely:
//!   distinct iterations must touch distinct elements (as in OpenMP).

mod expr;
#[cfg(test)]
mod tests;

use crate::ast::{ExprKind, ForLoop, LoopMode, Place, Program, Stmt, Type};
use crate::diagnostics::{CompileError, Result};
use crate::token::Span;
use expr::{check_arith, expect_type, is_builtin};
use std::collections::HashMap;

/// Tensors declared inside a block live on the stack; bigger ones must be top-level
/// (where they get static, zero-cost storage).
pub const MAX_STACK_TENSOR_BYTES: u64 = 256 * 1024;

pub struct Binding {
    pub ty: Type,
    pub mutable: bool,
}

/// An enclosing `parallel for` / `simd for` body.
struct Region {
    mode: LoopMode,
    /// Index of the scope that holds the loop body; bindings in lower scopes are shared.
    floor: usize,
    reduce: Vec<String>,
}

pub struct Sema {
    scopes: Vec<HashMap<String, Binding>>,
    regions: Vec<Region>,
}

const RESERVED: &[&str] = &["print", "fn", "if", "else", "while", "return", "struct"];

pub fn check_program(program: &mut Program) -> Result<()> {
    let mut sema = Sema { scopes: vec![HashMap::new()], regions: Vec::new() };
    sema.block(&mut program.stmts)
}

impl Sema {
    fn block(&mut self, stmts: &mut [Stmt]) -> Result<()> {
        stmts.iter_mut().try_for_each(|s| self.stmt(s))
    }

    /// Finds a visible binding and the index of the scope that declares it.
    fn lookup(&self, name: &str, span: Span) -> Result<(&Binding, usize)> {
        self.scopes
            .iter()
            .enumerate()
            .rev()
            .find_map(|(i, scope)| scope.get(name).map(|b| (b, i)))
            .ok_or_else(|| CompileError::new(format!("undeclared variable `{name}`"), span))
    }

    fn declare(&mut self, name: &str, binding: Binding, span: Span) -> Result<()> {
        if RESERVED.contains(&name) || Type::from_name(name).is_some() || is_builtin(name) {
            return Err(CompileError::new(format!("`{name}` is a reserved name"), span));
        }
        if self.lookup(name, span).is_ok() {
            return Err(CompileError::new(format!("variable `{name}` is already declared"), span));
        }
        self.scopes.last_mut().unwrap().insert(name.to_string(), binding);
        Ok(())
    }

    fn stmt(&mut self, stmt: &mut Stmt) -> Result<()> {
        match stmt {
            Stmt::Decl { name, mutable, ty, init, span } => {
                let actual = self.decl_type(*ty, init.as_mut(), *span)?;
                *ty = Some(actual);
                self.declare(name, Binding { ty: actual, mutable: *mutable }, *span)
            }
            Stmt::Assign { target, op, value, span } => {
                let (binding, scope) = self.lookup(target.name(), *span)?;
                let (ty, mutable) = (binding.ty, binding.mutable);
                let name = target.name().to_string();
                if !mutable {
                    return Err(CompileError::new(
                        format!("cannot assign to immutable variable `{name}` (declare it with `var`)"),
                        *span,
                    ));
                }
                let target_ty = match target {
                    Place::Var(_) if matches!(ty, Type::Tensor(_)) => {
                        return Err(CompileError::new(
                            format!("cannot assign a whole tensor; assign elements like `{name}[i] = ...`"),
                            *span,
                        ))
                    }
                    Place::Var(_) => {
                        self.check_shared_write(&name, scope, *span)?;
                        ty
                    }
                    Place::Index(_, idx) => self.index(&name, ty, idx, *span)?,
                };
                let actual = self.expr(value, Some(target_ty))?;
                expect_type(target_ty, actual, value.span)?;
                if let Some(op) = op {
                    check_arith(*op, target_ty, *span)?;
                }
                Ok(())
            }
            Stmt::Print { args, .. } => args.iter_mut().try_for_each(|a| self.expr(a, None).map(drop)),
            Stmt::For(l) => self.for_loop(l),
        }
    }

    /// Resolves the type of a declaration and checks its initializer.
    fn decl_type(&mut self, declared: Option<Type>, init: Option<&mut crate::ast::Expr>, span: Span) -> Result<Type> {
        let Some(Type::Tensor(t)) = declared else {
            let init = init.expect("parser requires initializers for scalars");
            if let ExprKind::ArrayLit(_) = init.kind {
                return Err(CompileError::new(
                    "array literal needs a tensor type, e.g. `let v: tensor<f32, [3]> = [1, 2, 3];`",
                    init.span,
                ));
            }
            let actual = self.expr(init, declared)?;
            if let Some(d) = declared {
                expect_type(d, actual, init.span)?;
            }
            return Ok(actual);
        };
        let tensor = Type::Tensor(t);
        let bytes = tensor.byte_size().filter(|b| *b <= 1 << 36);
        let Some(bytes) = bytes else {
            return Err(CompileError::new(format!("`{tensor}` is too large (limit 64 GiB)"), span));
        };
        if self.scopes.len() > 1 && bytes > MAX_STACK_TENSOR_BYTES {
            return Err(CompileError::new(
                format!(
                    "`{tensor}` ({bytes} bytes) is too large for a block-local tensor (limit {} KiB); \
                     declare it at top level",
                    MAX_STACK_TENSOR_BYTES / 1024
                ),
                span,
            ));
        }
        match init {
            None => {}
            Some(init) => {
                let ExprKind::ArrayLit(items) = &mut init.kind else {
                    return Err(CompileError::new(
                        "a tensor can only be initialized with an array literal `[...]` (or omitted for zeros)",
                        init.span,
                    ));
                };
                let len = t.len().unwrap_or(0);
                if items.len() as u64 != len {
                    return Err(CompileError::new(
                        format!("`{tensor}` has {len} elements but the literal has {}", items.len()),
                        init.span,
                    ));
                }
                for item in items.iter_mut() {
                    let ty = self.expr(item, Some(t.elem()))?;
                    expect_type(t.elem(), ty, item.span)?;
                }
                init.ty = Some(tensor);
            }
        }
        Ok(tensor)
    }

    /// Rejects writes to a scalar shared across iterations of an enclosing parallel/SIMD loop.
    fn check_shared_write(&self, name: &str, scope: usize, span: Span) -> Result<()> {
        for region in &self.regions {
            if scope < region.floor && !region.reduce.iter().any(|r| r == name) {
                let kind = if region.mode == LoopMode::Parallel { "parallel" } else { "simd" };
                return Err(CompileError::new(
                    format!(
                        "data race: `{name}` is shared by all iterations of this `{kind} for`; \
                         add `reduce(+: {name})` to the loop or declare it inside the loop"
                    ),
                    span,
                ));
            }
        }
        Ok(())
    }

    fn for_loop(&mut self, l: &mut ForLoop) -> Result<()> {
        let ty = self.unify_operands(&mut l.start, &mut l.end, None)?;
        if !ty.is_int() {
            return Err(CompileError::new(format!("loop bounds must be integers, found `{ty}`"), l.start.span));
        }
        l.var_ty = Some(ty);
        if l.mode != LoopMode::Seq {
            // Allowed: `simd for` inside `parallel for`. Anything else nested is rejected.
            if l.mode == LoopMode::Parallel && !self.regions.is_empty() {
                return Err(CompileError::new(
                    "`parallel for` cannot be nested inside another `parallel for` or `simd for`",
                    l.span,
                ));
            }
            if self.regions.iter().any(|r| r.mode == LoopMode::Simd) {
                return Err(CompileError::new("`simd for` loops cannot be nested", l.span));
            }
            for r in &l.reduce {
                let (b, scope) = self.lookup(&r.name, r.span)?;
                if !b.mutable || !b.ty.is_numeric() {
                    return Err(CompileError::new(
                        format!("reduction variable `{}` must be a numeric `var`, found `{}`", r.name, b.ty),
                        r.span,
                    ));
                }
                // The variable must also be writable in every enclosing region.
                self.check_shared_write(&r.name, scope, r.span)?;
            }
        } else if let Some(r) = l.reduce.first() {
            return Err(CompileError::new("`reduce` is only allowed on `parallel for` and `simd for`", r.span));
        }

        self.scopes.push(HashMap::new());
        if l.mode != LoopMode::Seq {
            let reduce = l.reduce.iter().map(|r| r.name.clone()).collect();
            self.regions.push(Region { mode: l.mode, floor: self.scopes.len() - 1, reduce });
        }
        let result = self
            .declare(&l.var, Binding { ty, mutable: false }, l.span)
            .and_then(|_| self.block(&mut l.body));
        if l.mode != LoopMode::Seq {
            self.regions.pop();
        }
        self.scopes.pop();
        result
    }
}
