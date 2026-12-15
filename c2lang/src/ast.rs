//! Abstract syntax tree. Types are written as syntactic `TypeExpr`s by the parser and
//! resolved to interned `Type`s by sema, which also fills every `Expr::ty`.

use crate::token::Span;
pub use crate::types::Type;

/// A type as written in the source.
#[derive(Debug, Clone, PartialEq)]
pub enum TypeExpr {
    /// Scalar or struct name.
    Named(String, Span),
    Tensor { elem: Box<TypeExpr>, dims: Vec<DimExpr>, span: Span },
    Ptr { pointee: Box<TypeExpr>, volatile: bool },
    Ref { inner: Box<TypeExpr>, mutable: bool },
    Vec { elem: Box<TypeExpr>, lanes: DimExpr },
    Atomic(Box<TypeExpr>),
    Device(Box<TypeExpr>),
}

#[derive(Debug, Clone, PartialEq)]
pub enum DimExpr {
    Lit(u64),
    /// A `const` name.
    Name(String, Span),
    Dyn,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinOp {
    Add,
    Sub,
    Mul,
    Div,
    Rem,
    MatMul,
    BitAnd,
    BitOr,
    BitXor,
    Shl,
    Shr,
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
            BinOp::MatMul => "@",
            BinOp::BitAnd => "&",
            BinOp::BitOr => "|",
            BinOp::BitXor => "^",
            BinOp::Shl => "<<",
            BinOp::Shr => ">>",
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

    pub fn is_bitwise(self) -> bool {
        matches!(self, BinOp::BitAnd | BinOp::BitOr | BinOp::BitXor | BinOp::Shl | BinOp::Shr)
    }

    pub fn is_comparison(self) -> bool {
        matches!(self, BinOp::Eq | BinOp::Ne | BinOp::Lt | BinOp::Le | BinOp::Gt | BinOp::Ge)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnOp {
    Neg,
    Not,
    BitNot,
    /// `&x` — address of a mutable place.
    Addr,
    /// `*p` — pointer dereference.
    Deref,
}

/// One position inside `x[...]`.
#[derive(Debug, Clone, PartialEq)]
pub enum IndexArg {
    /// `i` — selects one element and drops the dimension.
    At(Expr),
    /// `a..b`, `a..`, `..b` — keeps the dimension.
    Range(Option<Expr>, Option<Expr>),
    /// `:` — the whole dimension.
    Full,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ExprKind {
    Int(u64),
    Float(f64),
    Bool(bool),
    Str(String),
    Var(String),
    Field(Box<Expr>, String),
    /// Element access, slicing, pointer indexing and vector lanes.
    Index(Box<Expr>, Vec<IndexArg>),
    /// User function, extern function or builtin.
    Call(String, Vec<Expr>),
    StructLit(String, Vec<(String, Expr)>),
    /// `[a, b, c]` — flat, row-major tensor initializer.
    ArrayLit(Vec<Expr>),
    Unary(UnOp, Box<Expr>),
    Binary(BinOp, Box<Expr>, Box<Expr>),
    /// The target type is recorded in `Expr::ty` by sema.
    Cast(Box<Expr>, TypeExpr),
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoopMode {
    Seq,
    Parallel,
    Simd,
}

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
    pub var_ty: Option<Type>,
    pub start: Expr,
    pub end: Expr,
    pub reduce: Vec<Reduction>,
    pub body: Vec<Stmt>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Stmt {
    /// `let`/`var` declaration; `init` may be omitted for zero-initialized values.
    Decl { name: String, mutable: bool, ty: Option<TypeExpr>, resolved: Option<Type>, init: Option<Expr>, span: Span },
    Assign { target: Expr, op: Option<BinOp>, value: Expr, span: Span },
    /// A call evaluated for its effects.
    Expr(Expr),
    Print { args: Vec<Expr>, span: Span },
    If { cond: Expr, then: Vec<Stmt>, els: Option<Vec<Stmt>>, span: Span },
    While { cond: Expr, body: Vec<Stmt>, span: Span },
    For(Box<ForLoop>),
    Break(Span),
    Continue(Span),
    Return(Option<Expr>, Span),
    Block(Vec<Stmt>, Span),
    /// `launch kernel[grid, block](args);`
    Launch { kernel: String, grid: Expr, block: Expr, args: Vec<Expr>, span: Span },
}

impl Stmt {
    pub fn span(&self) -> Span {
        match self {
            Stmt::Decl { span, .. }
            | Stmt::Assign { span, .. }
            | Stmt::Print { span, .. }
            | Stmt::If { span, .. }
            | Stmt::While { span, .. }
            | Stmt::Break(span)
            | Stmt::Continue(span)
            | Stmt::Return(_, span)
            | Stmt::Block(_, span)
            | Stmt::Launch { span, .. } => *span,
            Stmt::Expr(e) => e.span,
            Stmt::For(l) => l.span,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Param {
    pub name: String,
    pub ty: TypeExpr,
    pub resolved: Option<Type>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FnDecl {
    pub name: String,
    pub params: Vec<Param>,
    pub ret: Option<TypeExpr>,
    pub ret_resolved: Option<Type>,
    pub body: Vec<Stmt>,
    pub inline: bool,
    /// `@kernel fn` — a GPU kernel, launched with `launch`.
    pub kernel: bool,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExternFn {
    pub name: String,
    pub params: Vec<Param>,
    pub ret: Option<TypeExpr>,
    pub ret_resolved: Option<Type>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FieldDecl {
    pub name: String,
    pub ty: TypeExpr,
    pub resolved: Option<Type>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StructDecl {
    pub name: String,
    pub fields: Vec<FieldDecl>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ConstDecl {
    pub name: String,
    pub ty: Option<TypeExpr>,
    pub resolved: Option<Type>,
    pub value: Expr,
    pub span: Span,
}

/// One parsed file.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Module {
    pub imports: Vec<(String, Span)>,
    pub fns: Vec<FnDecl>,
    pub externs: Vec<ExternFn>,
    pub structs: Vec<StructDecl>,
    pub consts: Vec<ConstDecl>,
    pub stmts: Vec<Stmt>,
}

/// The whole program after all imports are merged; `main` holds the main file's
/// top-level statements.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Program {
    pub fns: Vec<FnDecl>,
    pub externs: Vec<ExternFn>,
    pub structs: Vec<StructDecl>,
    pub consts: Vec<ConstDecl>,
    pub main: Vec<Stmt>,
}
