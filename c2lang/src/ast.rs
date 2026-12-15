//! Abstract syntax tree for C// programs.

use crate::token::Span;
pub use crate::types::{TensorType, Type};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinOp {
    Add,
    Sub,
    Mul,
    Div,
    Rem,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    And,
    Or,
}

impl BinOp {
    pub fn symbol(self) -> &'static str {
        match self {
            BinOp::Add => "+",
            BinOp::Sub => "-",
            BinOp::Mul => "*",
            BinOp::Div => "/",
            BinOp::Rem => "%",
            BinOp::Eq => "==",
            BinOp::Ne => "!=",
            BinOp::Lt => "<",
            BinOp::Le => "<=",
            BinOp::Gt => ">",
            BinOp::Ge => ">=",
            BinOp::And => "&&",
            BinOp::Or => "||",
        }
    }

    pub fn is_arithmetic(self) -> bool {
        matches!(self, BinOp::Add | BinOp::Sub | BinOp::Mul | BinOp::Div | BinOp::Rem)
    }

    pub fn is_comparison(self) -> bool {
        matches!(self, BinOp::Eq | BinOp::Ne | BinOp::Lt | BinOp::Le | BinOp::Gt | BinOp::Ge)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnOp {
    Neg,
    Not,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ExprKind {
    Int(u64),
    Float(f64),
    Bool(bool),
    Str(String),
    Var(String),
    Unary(UnOp, Box<Expr>),
    Binary(BinOp, Box<Expr>, Box<Expr>),
    Cast(Box<Expr>, Type),
    /// `t[i, j]` — element of a tensor variable.
    Index(String, Vec<Expr>),
    /// `name(args)` — a builtin function call (`now`, `sqrt`, `threads`, ...).
    Call(String, Vec<Expr>),
    /// `[a, b, c]` — flat, row-major tensor initializer.
    ArrayLit(Vec<Expr>),
}

/// An expression. `ty` is `None` after parsing and filled in by semantic analysis.
#[derive(Debug, Clone, PartialEq)]
pub struct Expr {
    pub kind: ExprKind,
    pub span: Span,
    pub ty: Option<Type>,
}

impl Expr {
    pub fn new(kind: ExprKind, span: Span) -> Self {
        Expr { kind, span, ty: None }
    }

    /// The type assigned by sema. Panics if called before type checking (a compiler bug).
    pub fn ty(&self) -> Type {
        self.ty.expect("expression was not type-checked")
    }
}

/// The left-hand side of an assignment.
#[derive(Debug, Clone, PartialEq)]
pub enum Place {
    Var(String),
    Index(String, Vec<Expr>),
}

impl Place {
    pub fn name(&self) -> &str {
        match self {
            Place::Var(n) | Place::Index(n, _) => n,
        }
    }
}

/// How a `for` loop is executed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoopMode {
    /// `for` — ordinary sequential loop.
    Seq,
    /// `parallel for` — iterations are distributed over all CPU cores.
    Parallel,
    /// `simd for` — single thread, iterations are vectorized (SIMD lanes).
    Simd,
}

/// `reduce(+: sum)` — a variable combined across iterations/threads with `op`.
#[derive(Debug, Clone, PartialEq)]
pub struct Reduction {
    pub op: BinOp,
    pub name: String,
    pub span: Span,
}

/// `[parallel|simd] for var in start..end [reduce(op: x, ...)] { body }`
#[derive(Debug, Clone, PartialEq)]
pub struct ForLoop {
    pub mode: LoopMode,
    pub var: String,
    /// Type of the induction variable, filled in by sema.
    pub var_ty: Option<Type>,
    pub start: Expr,
    pub end: Expr,
    pub reduce: Vec<Reduction>,
    pub body: Vec<Stmt>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Stmt {
    /// `let x: T = e;` (immutable) or `var x: T = e;` (mutable).
    /// `init` may be omitted only for tensors, which are then zero-filled.
    Decl { name: String, mutable: bool, ty: Option<Type>, init: Option<Expr>, span: Span },
    /// `place = e;` or compound `place op= e;` (op = Some(..)).
    Assign { target: Place, op: Option<BinOp>, value: Expr, span: Span },
    /// `print(a, b, ...);` — space separated, newline terminated.
    Print { args: Vec<Expr>, span: Span },
    For(Box<ForLoop>),
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Program {
    pub stmts: Vec<Stmt>,
}
