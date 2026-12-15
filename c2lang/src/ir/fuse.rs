//! Kernel fusion: partitions an IR graph into the smallest number of passes over memory.
//!
//! Rules:
//! - A maximal tree of elementwise nodes (`+ - * /`, negation, math, casts, with
//!   broadcasting) becomes one loop nest.
//! - If such a region consumes exactly one matmul whose shape is the region's shape, the
//!   region becomes the matmul's epilogue: `relu(x @ w + b)` is one GEMM whose results are
//!   biased and activated while still in registers.
//! - Row operators and stand-alone matmuls are kernels of their own; their inputs are
//!   materialized first unless they are leaves (existing storage, read in place).

use super::{Graph, Node, NodeId};
use crate::types::Dim;
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq)]
pub enum Kernel {
    /// One loop nest computing the elementwise tree rooted at `root`.
    Elementwise { root: NodeId },
    /// GEMM for matmul node `mm`; `epilogue` is the elementwise tree applied to each
    /// result element (equal to `mm` when there is nothing to fuse).
    Gemm { mm: NodeId, epilogue: NodeId },
    /// Softmax, layernorm, axis sum or transpose-copy of node `.0`.
    Row(NodeId),
}

impl Kernel {
    pub fn output(&self) -> NodeId {
        match self {
            Kernel::Elementwise { root } => *root,
            Kernel::Gemm { epilogue, .. } => *epilogue,
            Kernel::Row(n) => *n,
        }
    }

    pub fn name(&self) -> &'static str {
        match self {
            Kernel::Elementwise { .. } => "elementwise",
            Kernel::Gemm { mm, epilogue } if mm == epilogue => "gemm",
            Kernel::Gemm { .. } => "gemm+epilogue",
            Kernel::Row(_) => "row-op",
        }
    }
}

/// Kernels in execution order. The last kernel produces the graph's root.
#[derive(Debug, Default)]
pub struct Plan {
    pub kernels: Vec<Kernel>,
    outputs: HashSet<NodeId>,
}

impl Plan {
    /// True if node `n` is the output of some kernel (stored in a temporary or the result).
    pub fn materialized(&self, n: NodeId) -> bool {
        self.outputs.contains(&n)
    }

    fn push(&mut self, k: Kernel) {
        self.outputs.insert(k.output());
        self.kernels.push(k);
    }
}

pub fn fuse(g: &Graph) -> Plan {
    let mut plan = Plan::default();
    ensure(g, &mut plan, g.root);
    plan
}

/// Makes node `n` available: leaves already are; anything else gets a kernel.
fn ensure(g: &Graph, plan: &mut Plan, n: NodeId) {
    if plan.materialized(n) {
        return;
    }
    match &g.nodes[n].0 {
        Node::Leaf(_) | Node::Scalar(_) => {}
        node if node.is_elementwise() => region(g, plan, n),
        Node::MatMul(a, b) => {
            ensure(g, plan, *a);
            ensure(g, plan, *b);
            plan.push(Kernel::Gemm { mm: n, epilogue: n });
        }
        _ => {
            for i in g.inputs(n) {
                ensure(g, plan, i);
            }
            plan.push(Kernel::Row(n));
        }
    }
}

/// The inputs of the elementwise region rooted at `n` (first non-elementwise nodes).
pub fn region_inputs(g: &Graph, n: NodeId, out: &mut Vec<NodeId>) {
    for i in g.inputs(n) {
        if g.nodes[i].0.is_elementwise() {
            region_inputs(g, i, out);
        } else {
            out.push(i);
        }
    }
}

fn region(g: &Graph, plan: &mut Plan, root: NodeId) {
    let mut inputs = Vec::new();
    region_inputs(g, root, &mut inputs);
    let mms: Vec<NodeId> = inputs.iter().copied().filter(|&i| matches!(g.nodes[i].0, Node::MatMul(..))).collect();
    if let [mm] = mms[..] {
        if fusable(g, mm, root, &inputs) {
            let Node::MatMul(a, b) = g.nodes[mm].0 else { unreachable!() };
            ensure(g, plan, a);
            ensure(g, plan, b);
            for &i in inputs.iter().filter(|&&i| i != mm) {
                ensure(g, plan, i);
            }
            plan.push(Kernel::Gemm { mm, epilogue: root });
            return;
        }
    }
    for i in inputs {
        ensure(g, plan, i);
    }
    plan.push(Kernel::Elementwise { root });
}

/// The matmul fixes the output shape of the epilogue: every other operand must broadcast
/// into it (checked statically where shapes are known, at run time otherwise).
fn fusable(g: &Graph, mm: NodeId, root: NodeId, inputs: &[NodeId]) -> bool {
    let dims = |n: NodeId| g.ty(n).as_tensor().map(|t| t.1);
    let (Some(md), Some(rd)) = (dims(mm), dims(root)) else { return false };
    let conflict = |a: &Dim, b: &Dim| matches!((a, b), (Dim::Fixed(x), Dim::Fixed(y)) if x != y);
    if rd.len() != 2 || md.iter().zip(&rd).any(|(a, b)| conflict(a, b)) {
        return false;
    }
    inputs.iter().filter(|&&i| i != mm).all(|&i| match dims(i) {
        None => true,
        Some(d) => {
            d.len() <= 2
                && d.iter().rev().zip(md.iter().rev()).all(|(x, m)| *x == Dim::Fixed(1) || !conflict(x, m))
        }
    })
}
