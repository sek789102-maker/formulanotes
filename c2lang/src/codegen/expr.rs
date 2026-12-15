//! Expression lowering to C++.

use super::{cpp_type, var_name};
use crate::ast::{BinOp, Expr, ExprKind, TensorType, Type, UnOp};
use std::collections::HashMap;
use std::fmt::Write;

/// Types narrower than `int` are promoted by C++; results must be truncated back
/// so that C// arithmetic keeps the declared width.
pub fn needs_narrowing(ty: Type) -> bool {
    matches!(ty, Type::I8 | Type::I16 | Type::U8 | Type::U16)
}

pub fn expr_to_cpp(e: &Expr, cx: &Shapes) -> String {
    match &e.kind {
        ExprKind::Int(v) => int_literal(*v, e.ty()),
        ExprKind::Float(v) => float_literal(*v, e.ty()),
        ExprKind::Bool(b) => b.to_string(),
        ExprKind::Str(s) => format!("std::string_view{{{}, {}}}", c_string(s), s.len()),
        ExprKind::Var(name) => var_name(name),
        ExprKind::Unary(UnOp::Neg, inner) => {
            if let ExprKind::Int(v) = inner.kind {
                if v > 0 && v - 1 == min_magnitude_minus_one(e.ty()) {
                    return format!("std::numeric_limits<{}>::min()", cpp_type(e.ty()));
                }
            }
            narrow(e.ty(), format!("(-{})", expr_to_cpp(inner, cx)))
        }
        ExprKind::Unary(UnOp::Not, inner) => format!("(!{})", expr_to_cpp(inner, cx)),
        ExprKind::Binary(op, l, r) => {
            let (lc, rc) = (expr_to_cpp(l, cx), expr_to_cpp(r, cx));
            if *op == BinOp::Rem && l.ty().is_float() {
                return format!("std::fmod({lc}, {rc})");
            }
            let code = format!("({lc} {} {rc})", op.symbol());
            if op.is_arithmetic() {
                narrow(e.ty(), code)
            } else {
                code
            }
        }
        ExprKind::Cast(inner, ty) => {
            if inner.ty() == *ty {
                expr_to_cpp(inner, cx)
            } else {
                format!("static_cast<{}>({})", cpp_type(*ty), expr_to_cpp(inner, cx))
            }
        }
        ExprKind::Index(name, idx) => index_to_cpp(name, idx, cx),
        ExprKind::Call(name, args) => call_to_cpp(name, args, e.ty(), cx),
        ExprKind::ArrayLit(_) => unreachable!("array literals are lowered by the declaration"),
    }
}

/// Tensor shapes visible during code generation (variable name → type).
pub type Shapes = HashMap<String, TensorType>;

/// `t[i, j]` → `v_t.data[(size_t)i * stride0 + (size_t)j]` (row-major, unchecked).
pub fn index_to_cpp(name: &str, idx: &[Expr], cx: &Shapes) -> String {
    let strides = cx.get(name).expect("tensor declared before use").strides();
    let terms: Vec<String> = idx
        .iter()
        .zip(strides)
        .map(|(e, stride)| {
            let i = match &e.kind {
                ExprKind::Int(v) => format!("{v}u"),
                _ => format!("static_cast<std::size_t>({})", expr_to_cpp(e, cx)),
            };
            if stride == 1 {
                i
            } else {
                format!("{i} * {stride}u")
            }
        })
        .collect();
    format!("{}.data[{}]", var_name(name), terms.join(" + "))
}

fn call_to_cpp(name: &str, args: &[Expr], ty: Type, cx: &Shapes) -> String {
    let a: Vec<String> = args.iter().map(|e| expr_to_cpp(e, cx)).collect();
    match name {
        "now" => "c2rt::now()".into(),
        "threads" => "c2rt::threads()".into(),
        "min" | "max" => narrow(ty, format!("std::{name}<{}>({}, {})", cpp_type(ty), a[0], a[1])),
        "abs" if !ty.is_signed() && ty.is_int() => a[0].clone(),
        "abs" => narrow(ty, format!("std::abs({})", a[0])),
        _ => format!("std::{name}({})", a[0]),
    }
}

fn narrow(ty: Type, code: String) -> String {
    if needs_narrowing(ty) {
        format!("static_cast<{}>({code})", cpp_type(ty))
    } else {
        code
    }
}

/// For signed types, |MIN| - 1 (== MAX); used to detect literals like `-128` for `i8`.
fn min_magnitude_minus_one(ty: Type) -> u64 {
    match ty {
        Type::I8 => i8::MAX as u64,
        Type::I16 => i16::MAX as u64,
        Type::I32 => i32::MAX as u64,
        Type::I64 => i64::MAX as u64,
        _ => u64::MAX,
    }
}

fn int_literal(v: u64, ty: Type) -> String {
    match ty {
        Type::I32 => format!("{v}"),
        Type::I64 => format!("INT64_C({v})"),
        Type::U32 => format!("{v}u"),
        Type::U64 => format!("UINT64_C({v})"),
        Type::F32 => format!("{v}.0f"),
        Type::F64 => format!("{v}.0"),
        other => format!("static_cast<{}>({v})", cpp_type(other)),
    }
}

fn float_literal(v: f64, ty: Type) -> String {
    // `{:?}` prints the shortest representation that round-trips, always with `.` or `e`.
    let text = format!("{v:?}");
    if ty == Type::F32 {
        format!("{text}f")
    } else {
        text
    }
}

/// Encodes bytes as a C++ string literal. Non-printable/non-ASCII bytes become octal
/// escapes (always 3 digits, so a following digit can never extend the escape).
pub fn c_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for &b in s.as_bytes() {
        match b {
            b'"' => out.push_str("\\\""),
            b'\\' => out.push_str("\\\\"),
            b'\n' => out.push_str("\\n"),
            b'\t' => out.push_str("\\t"),
            b'?' => out.push_str("\\?"), // avoid trigraph surprises
            0x20..=0x7e => out.push(b as char),
            _ => {
                let _ = write!(out, "\\{b:03o}");
            }
        }
    }
    out.push('"');
    out
}
