//! C// tensor IR. Every tensor-valued expression is lowered from the typed AST into a
//! small dataflow graph whose leaves are AST sub-expressions (tensor places, calls,
//! scalars). The fusion pass (`fuse.rs`) then partitions the graph into kernels:
//! one loop nest per elementwise region, matmuls with their elementwise epilogue folded
//! in, and row operators (softmax, layernorm, axis sums) as boundaries.

pub mod fuse;
pub mod walk;
#[cfg(test)]
mod tests;

pub use fuse::{fuse, Kernel, Plan};

use crate::ast::{BinOp, Expr, ExprKind, UnOp};
use crate::types::Type;
use std::fmt::Write;

pub type NodeId = usize;

#[derive(Debug, Clone, PartialEq)]
pub enum Node {
    /// A tensor-valued AST leaf (variable, field, slice, view, call, constructor).
    Leaf(usize),
    /// A scalar-valued AST sub-expression, evaluated once before the kernel runs.
    Scalar(usize),
    Neg(NodeId),
    /// Elementwise math builtin (`relu`, `exp`, ...).
    Math(&'static str, NodeId),
    Binary(BinOp, NodeId, NodeId),
    Cast(Type, NodeId),
    MatMul(NodeId, NodeId),
    Softmax(NodeId),
    /// x, gamma, beta, optional eps (scalar node).
    LayerNorm(NodeId, NodeId, NodeId, Option<NodeId>),
    SumAxis(NodeId, usize),
    /// Transpose of a computed (non-place) tensor.
    Transpose(NodeId),
}

impl Node {
    pub fn is_elementwise(&self) -> bool {
        matches!(self, Node::Neg(_) | Node::Math(..) | Node::Binary(..) | Node::Cast(..))
    }
}

pub struct Graph<'a> {
    pub nodes: Vec<(Node, Type)>,
    pub leaves: Vec<&'a Expr>,
    pub root: NodeId,
}

impl<'a> Graph<'a> {
    pub fn ty(&self, n: NodeId) -> Type {
        self.nodes[n].1
    }

    fn push(&mut self, node: Node, ty: Type) -> NodeId {
        self.nodes.push((node, ty));
        self.nodes.len() - 1
    }

    fn leaf(&mut self, e: &'a Expr) -> NodeId {
        self.leaves.push(e);
        let i = self.leaves.len() - 1;
        let node = if e.ty().is_tensor() { Node::Leaf(i) } else { Node::Scalar(i) };
        self.push(node, e.ty())
    }

    /// Children of a node, in evaluation order.
    pub fn inputs(&self, n: NodeId) -> Vec<NodeId> {
        match &self.nodes[n].0 {
            Node::Leaf(_) | Node::Scalar(_) => vec![],
            Node::Neg(a) | Node::Math(_, a) | Node::Cast(_, a) | Node::Softmax(a) | Node::SumAxis(a, _) | Node::Transpose(a) => {
                vec![*a]
            }
            Node::Binary(_, a, b) | Node::MatMul(a, b) => vec![*a, *b],
            Node::LayerNorm(a, b, c, e) => {
                let mut v = vec![*a, *b, *c];
                v.extend(e);
                v
            }
        }
    }
}

/// True if `e` is computed by the IR (as opposed to being a leaf of it).
pub fn is_tensor_op(e: &Expr) -> bool {
    if !e.ty.is_some_and(|t| t.is_tensor()) {
        return false;
    }
    match &e.kind {
        ExprKind::Binary(..) | ExprKind::Cast(..) | ExprKind::Unary(UnOp::Neg, _) => true,
        ExprKind::Call(name, args) => match name.as_str() {
            "softmax" | "layernorm" | "sum" => true,
            "transpose" => !is_place(&args[0]),
            n => crate::sema::UNARY_MATH.contains(&n),
        },
        _ => false,
    }
}

/// Variables, fields and indexing: expressions that denote existing storage.
pub fn is_place(e: &Expr) -> bool {
    matches!(e.kind, ExprKind::Var(_) | ExprKind::Field(..) | ExprKind::Index(..) | ExprKind::Unary(UnOp::Deref, _))
}

/// Lowers a tensor expression (for which `is_tensor_op` holds) into a graph.
pub fn lower(e: &Expr) -> Graph<'_> {
    let mut g = Graph { nodes: Vec::new(), leaves: Vec::new(), root: 0 };
    g.root = lower_into(&mut g, e);
    g
}

fn lower_into<'a>(g: &mut Graph<'a>, e: &'a Expr) -> NodeId {
    if !is_tensor_op(e) {
        return g.leaf(e);
    }
    let ty = e.ty();
    let node = match &e.kind {
        ExprKind::Binary(BinOp::MatMul, a, b) => {
            let (a, b) = (lower_into(g, a), lower_into(g, b));
            Node::MatMul(a, b)
        }
        ExprKind::Binary(op, a, b) => {
            let (a, b) = (lower_into(g, a), lower_into(g, b));
            Node::Binary(*op, a, b)
        }
        ExprKind::Cast(inner, _) => Node::Cast(ty.as_tensor().unwrap().0, lower_into(g, inner)),
        ExprKind::Unary(_, inner) => Node::Neg(lower_into(g, inner)),
        ExprKind::Call(name, args) => {
            let mut ids: Vec<NodeId> = args.iter().map(|a| lower_into(g, a)).collect();
            match name.as_str() {
                "softmax" => Node::Softmax(ids[0]),
                "transpose" => Node::Transpose(ids[0]),
                "sum" => {
                    let ExprKind::Int(axis) = args[1].kind else { unreachable!("axis folded by sema") };
                    let axis = axis as usize;
                    ids.truncate(1);
                    Node::SumAxis(ids[0], axis)
                }
                "layernorm" => Node::LayerNorm(ids[0], ids[1], ids[2], ids.get(3).copied()),
                n => {
                    let name = crate::sema::UNARY_MATH.iter().find(|m| **m == n).unwrap();
                    Node::Math(name, ids[0])
                }
            }
        }
        _ => unreachable!("not a tensor op"),
    };
    g.push(node, ty)
}

/// Human-readable fusion plan (`c2c emit --ir`).
pub fn describe(g: &Graph, plan: &Plan) -> String {
    let mut s = String::new();
    for (k, kernel) in plan.kernels.iter().enumerate() {
        let out = kernel.output();
        let _ = write!(s, "  kernel {k}: {} -> %{out}: {}", kernel.name(), g.ty(out));
        if let Kernel::Gemm { epilogue, .. } | Kernel::Elementwise { root: epilogue } = kernel {
            let _ = write!(s, "  [{}]", expr_text(g, plan, *epilogue, *epilogue));
        }
        s.push('\n');
    }
    s
}

fn expr_text(g: &Graph, plan: &Plan, n: NodeId, top: NodeId) -> String {
    if plan.materialized(n) && n != top {
        return format!("%{n}");
    }
    match &g.nodes[n].0 {
        Node::Leaf(i) => format!("in{i}"),
        Node::Scalar(i) => format!("s{i}"),
        Node::Neg(a) => format!("-{}", expr_text(g, plan, *a, top)),
        Node::Math(f, a) => format!("{f}({})", expr_text(g, plan, *a, top)),
        Node::Cast(t, a) => format!("{} as {t}", expr_text(g, plan, *a, top)),
        Node::Binary(op, a, b) => format!("({} {} {})", expr_text(g, plan, *a, top), op.symbol(), expr_text(g, plan, *b, top)),
        Node::MatMul(a, b) => format!("({} @ {})", expr_text(g, plan, *a, top), expr_text(g, plan, *b, top)),
        other => format!("{other:?}"),
    }
}
