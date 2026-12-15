//! C++ spellings of C// types, literals and math functions.

use super::struct_name;
use crate::types::{Dim, Kind, Storage, Type};

/// The C++ type that stores a value of type `t`.
pub fn cpp_type(t: Type) -> String {
    match t.kind() {
        Kind::Void => "void".into(),
        Kind::I8 => "std::int8_t".into(),
        Kind::I16 => "std::int16_t".into(),
        Kind::I32 => "std::int32_t".into(),
        Kind::I64 => "std::int64_t".into(),
        Kind::U8 => "std::uint8_t".into(),
        Kind::U16 => "std::uint16_t".into(),
        Kind::U32 => "std::uint32_t".into(),
        Kind::U64 => "std::uint64_t".into(),
        Kind::F16 => "c2rt::f16".into(),
        Kind::BF16 => "c2rt::bf16".into(),
        Kind::F32 => "float".into(),
        Kind::F64 => "double".into(),
        Kind::Bool => "bool".into(),
        Kind::Str => "std::string_view".into(),
        Kind::Tensor { elem, dims, storage } => {
            let e = cpp_type(elem);
            match storage {
                Storage::Inline => {
                    let d: Vec<String> = dims.iter().map(|d| fixed(*d).to_string()).collect();
                    format!("c2rt::Fixed<{e}, {}>", d.join(", "))
                }
                Storage::Heap => format!("c2rt::Heap<{e}, {}>", dims.len()),
                Storage::View => format!("c2rt::View<{e}, {}>", dims.len()),
            }
        }
        Kind::Ptr { pointee, volatile } => {
            format!("{}{}*", if volatile { "volatile " } else { "" }, cpp_type(pointee))
        }
        Kind::Ref { inner, mutable } => {
            if let Some((elem, dims, _)) = inner.as_tensor() {
                return format!("c2rt::View<{}, {}>", cpp_type(elem), dims.len());
            }
            let pinned = inner.as_atomic().is_some() || inner.as_struct().is_some();
            if mutable || pinned {
                format!("{}&", cpp_type(inner))
            } else {
                format!("const {}&", cpp_type(inner))
            }
        }
        Kind::Vec { elem, lanes } => format!("c2rt::vec<{}, {lanes}>", cpp_type(elem)),
        Kind::Atomic(t) => format!("std::atomic<{}>", cpp_type(t)),
        Kind::Device(t) => format!("c2rt::Device<{}>", cpp_type(t)),
        Kind::Struct(n) => struct_name(&n),
    }
}

/// Parameter type inside a `@kernel fn`: device buffers become raw pointers.
pub fn kernel_param_type(t: Type) -> String {
    match t.as_device() {
        Some(e) => format!("{}*", cpp_type(e)),
        None => cpp_type(t),
    }
}

pub fn fixed(d: Dim) -> u64 {
    match d {
        Dim::Fixed(n) => n,
        Dim::Dyn => unreachable!("inline tensors have static shapes"),
    }
}

/// Integer types narrower than `int` (C++ would promote their arithmetic) and halves
/// (computed with excess precision): results are cast back to keep C// semantics.
pub fn needs_narrowing(t: Type) -> bool {
    matches!(t, Type::I8 | Type::I16 | Type::U8 | Type::U16) || t.is_half()
}

pub fn int_literal(v: u64, ty: Type) -> String {
    match ty {
        Type::I32 => format!("{v}"),
        Type::I64 if v <= i64::MAX as u64 => format!("INT64_C({v})"),
        Type::I64 => "INT64_MIN".into(),
        Type::U32 => format!("{v}u"),
        Type::U64 => format!("UINT64_C({v})"),
        Type::F32 => format!("{v}.0f"),
        Type::F64 => format!("{v}.0"),
        t if t.is_half() => format!("static_cast<{}>({v}.0f)", cpp_type(t)),
        other => format!("static_cast<{}>({v})", cpp_type(other)),
    }
}

pub fn float_literal(v: f64, ty: Type) -> String {
    let text = if v.is_infinite() {
        "__builtin_huge_val()".to_string()
    } else {
        // `{:?}` prints the shortest round-tripping form, always with `.` or `e`.
        format!("{v:?}")
    };
    match ty {
        Type::F32 if v.is_finite() => format!("{text}f"),
        Type::F64 => text,
        t => format!("static_cast<{}>({text})", cpp_type(t)),
    }
}

/// A unary math builtin applied to `arg` of scalar type `t`.
pub fn math_call(name: &str, t: Type, arg: &str) -> String {
    match name {
        "relu" | "gelu" | "sigmoid" => format!("c2rt::{name}({arg})"),
        _ if t.is_half() => format!("static_cast<{}>(std::{name}(static_cast<float>({arg})))", cpp_type(t)),
        _ => format!("std::{name}({arg})"),
    }
}

/// The accumulator type of a matmul over elements of type `t`.
pub fn gemm_acc(t: Type) -> &'static str {
    match t {
        Type::F64 => "double",
        t if t.is_int() => "std::int32_t",
        _ => "float",
    }
}

/// Element type and rank of a tensor type.
pub fn tensor_parts(t: Type) -> (Type, usize, Vec<Dim>, Storage) {
    let (e, d, s) = t.as_tensor().expect("tensor type");
    (e, d.len(), d, s)
}
