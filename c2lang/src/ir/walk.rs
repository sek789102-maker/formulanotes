//! Finds the outermost tensor expressions of a statement list (for `c2c emit --ir`).

use crate::ast::{Expr, ExprKind, IndexArg, Stmt};

pub fn stmts(body: &[Stmt], f: &mut dyn FnMut(&Expr)) {
    for s in body {
        match s {
            Stmt::Decl { init: Some(e), .. } | Stmt::Expr(e) | Stmt::Return(Some(e), _) => expr(e, f),
            Stmt::Assign { target, value, .. } => {
                expr(target, f);
                expr(value, f);
            }
            Stmt::Print { args, .. } => args.iter().for_each(|a| expr(a, f)),
            Stmt::If { cond, then, els, .. } => {
                expr(cond, f);
                stmts(then, f);
                if let Some(e) = els {
                    stmts(e, f);
                }
            }
            Stmt::While { cond, body, .. } => {
                expr(cond, f);
                stmts(body, f);
            }
            Stmt::For(l) => stmts(&l.body, f),
            Stmt::Block(b, _) => stmts(b, f),
            _ => {}
        }
    }
}

fn expr(e: &Expr, f: &mut dyn FnMut(&Expr)) {
    if super::is_tensor_op(e) {
        f(e);
        return;
    }
    match &e.kind {
        ExprKind::Field(b, _) | ExprKind::Unary(_, b) | ExprKind::Cast(b, _) => expr(b, f),
        ExprKind::Index(b, args) => {
            expr(b, f);
            for a in args {
                match a {
                    IndexArg::At(x) => expr(x, f),
                    IndexArg::Range(lo, hi) => lo.iter().chain(hi.iter()).for_each(|x| expr(x, f)),
                    IndexArg::Full => {}
                }
            }
        }
        ExprKind::Binary(_, l, r) => {
            expr(l, f);
            expr(r, f);
        }
        ExprKind::Call(_, args) | ExprKind::ArrayLit(args) => args.iter().for_each(|a| expr(a, f)),
        ExprKind::StructLit(_, fs) => fs.iter().for_each(|(_, x)| expr(x, f)),
        _ => {}
    }
}
