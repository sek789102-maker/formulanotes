//! The C// type system. `Type` is a `Copy` handle into a global interner, so recursive
//! types (pointers to tensors, struct fields, ...) stay cheap to pass around and compare.

use std::collections::HashMap;
use std::fmt;
use std::sync::{Mutex, OnceLock};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Type(u32);

/// One tensor dimension: known at compile time or only at run time (`?`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Dim {
    Fixed(u64),
    Dyn,
}

/// How a tensor value is represented.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Storage {
    /// Fully static shape, elements stored inline (`c2rt::Tensor<T, N>`).
    Inline,
    /// Owned heap buffer, move-only, freed by RAII (`c2rt::Heap<T, R>`).
    Heap,
    /// Non-owning strided view (`c2rt::View<T, R>`), e.g. a slice or transpose.
    View,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Kind {
    Void,
    I8,
    I16,
    I32,
    I64,
    U8,
    U16,
    U32,
    U64,
    F16,
    BF16,
    F32,
    F64,
    Bool,
    Str,
    Tensor { elem: Type, dims: Vec<Dim>, storage: Storage },
    Ptr { pointee: Type, volatile: bool },
    /// Parameter passing mode `&T` / `&mut T`.
    Ref { inner: Type, mutable: bool },
    Vec { elem: Type, lanes: u32 },
    Atomic(Type),
    Device(Type),
    Struct(String),
}

const PRIMS: [Kind; 15] = [
    Kind::Void,
    Kind::I8,
    Kind::I16,
    Kind::I32,
    Kind::I64,
    Kind::U8,
    Kind::U16,
    Kind::U32,
    Kind::U64,
    Kind::F16,
    Kind::BF16,
    Kind::F32,
    Kind::F64,
    Kind::Bool,
    Kind::Str,
];

struct Interner {
    kinds: Vec<Kind>,
    ids: HashMap<Kind, u32>,
}

fn interner() -> &'static Mutex<Interner> {
    static INTERNER: OnceLock<Mutex<Interner>> = OnceLock::new();
    INTERNER.get_or_init(|| {
        let kinds: Vec<Kind> = PRIMS.to_vec();
        let ids = kinds.iter().enumerate().map(|(i, k)| (k.clone(), i as u32)).collect();
        Mutex::new(Interner { kinds, ids })
    })
}

impl Type {
    pub const VOID: Type = Type(0);
    pub const I8: Type = Type(1);
    pub const I16: Type = Type(2);
    pub const I32: Type = Type(3);
    pub const I64: Type = Type(4);
    pub const U8: Type = Type(5);
    pub const U16: Type = Type(6);
    pub const U32: Type = Type(7);
    pub const U64: Type = Type(8);
    pub const F16: Type = Type(9);
    pub const BF16: Type = Type(10);
    pub const F32: Type = Type(11);
    pub const F64: Type = Type(12);
    pub const BOOL: Type = Type(13);
    pub const STR: Type = Type(14);

    pub fn intern(kind: Kind) -> Type {
        let mut i = interner().lock().unwrap();
        if let Some(&id) = i.ids.get(&kind) {
            return Type(id);
        }
        let id = i.kinds.len() as u32;
        i.kinds.push(kind.clone());
        i.ids.insert(kind, id);
        Type(id)
    }

    pub fn kind(self) -> Kind {
        interner().lock().unwrap().kinds[self.0 as usize].clone()
    }

    pub fn tensor(elem: Type, dims: Vec<Dim>, storage: Storage) -> Type {
        Type::intern(Kind::Tensor { elem, dims, storage })
    }

    pub fn ptr(pointee: Type, volatile: bool) -> Type {
        Type::intern(Kind::Ptr { pointee, volatile })
    }

    pub fn from_name(name: &str) -> Option<Type> {
        Some(match name {
            "i8" | "int8" => Type::I8,
            "i16" => Type::I16,
            "i32" => Type::I32,
            "i64" => Type::I64,
            "u8" => Type::U8,
            "u16" => Type::U16,
            "u32" => Type::U32,
            "u64" => Type::U64,
            "f16" => Type::F16,
            "bf16" => Type::BF16,
            "f32" => Type::F32,
            "f64" => Type::F64,
            "bool" => Type::BOOL,
            "str" => Type::STR,
            "void" => Type::VOID,
            _ => return None,
        })
    }

    pub fn is_int(self) -> bool {
        (1..=8).contains(&self.0)
    }

    pub fn is_signed(self) -> bool {
        (1..=4).contains(&self.0)
    }

    pub fn is_float(self) -> bool {
        (9..=12).contains(&self.0)
    }

    /// `f16` and `bf16`: stored narrow, computed in `f32`.
    pub fn is_half(self) -> bool {
        self == Type::F16 || self == Type::BF16
    }

    pub fn is_numeric(self) -> bool {
        self.is_int() || self.is_float()
    }

    /// Plain copyable scalar values: numbers, bools and pointers.
    pub fn is_value_scalar(self) -> bool {
        self.is_numeric() || self == Type::BOOL || self.as_ptr().is_some()
    }

    pub fn as_tensor(self) -> Option<(Type, Vec<Dim>, Storage)> {
        match self.kind() {
            Kind::Tensor { elem, dims, storage } => Some((elem, dims, storage)),
            _ => None,
        }
    }

    pub fn is_tensor(self) -> bool {
        self.as_tensor().is_some()
    }

    pub fn as_ptr(self) -> Option<(Type, bool)> {
        match self.kind() {
            Kind::Ptr { pointee, volatile } => Some((pointee, volatile)),
            _ => None,
        }
    }

    pub fn as_ref(self) -> Option<(Type, bool)> {
        match self.kind() {
            Kind::Ref { inner, mutable } => Some((inner, mutable)),
            _ => None,
        }
    }


    pub fn as_vec(self) -> Option<(Type, u32)> {
        match self.kind() {
            Kind::Vec { elem, lanes } => Some((elem, lanes)),
            _ => None,
        }
    }

    pub fn as_atomic(self) -> Option<Type> {
        match self.kind() {
            Kind::Atomic(t) => Some(t),
            _ => None,
        }
    }

    pub fn as_device(self) -> Option<Type> {
        match self.kind() {
            Kind::Device(t) => Some(t),
            _ => None,
        }
    }

    pub fn as_struct(self) -> Option<String> {
        match self.kind() {
            Kind::Struct(n) => Some(n),
            _ => None,
        }
    }

    /// Size in bytes of one scalar (non-scalars: `None`).
    pub fn scalar_size(self) -> Option<u64> {
        Some(match self.0 {
            1 | 5 | 13 => 1,
            2 | 6 | 9 | 10 => 2,
            3 | 7 | 11 => 4,
            4 | 8 | 12 => 8,
            _ => return None,
        })
    }
}

/// Total element count of a fully static shape.
pub fn static_len(dims: &[Dim]) -> Option<u64> {
    dims.iter().try_fold(1u64, |acc, d| match d {
        Dim::Fixed(n) => acc.checked_mul(*n),
        Dim::Dyn => None,
    })
}

impl fmt::Display for Type {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let simple = match self.kind() {
            Kind::Void => "void",
            Kind::I8 => "i8",
            Kind::I16 => "i16",
            Kind::I32 => "i32",
            Kind::I64 => "i64",
            Kind::U8 => "u8",
            Kind::U16 => "u16",
            Kind::U32 => "u32",
            Kind::U64 => "u64",
            Kind::F16 => "f16",
            Kind::BF16 => "bf16",
            Kind::F32 => "f32",
            Kind::F64 => "f64",
            Kind::Bool => "bool",
            Kind::Str => "str",
            Kind::Tensor { elem, dims, storage } => {
                let dims: Vec<String> = dims
                    .iter()
                    .map(|d| match d {
                        Dim::Fixed(n) => n.to_string(),
                        Dim::Dyn => "?".into(),
                    })
                    .collect();
                let what = if storage == Storage::View { "view" } else { "tensor" };
                return write!(f, "{what}<{elem}, [{}]>", dims.join(", "));
            }
            Kind::Ptr { pointee, volatile } => {
                return write!(f, "*{}{pointee}", if volatile { "volatile " } else { "" })
            }
            Kind::Ref { inner, mutable } => return write!(f, "&{}{inner}", if mutable { "mut " } else { "" }),
            Kind::Vec { elem, lanes } => return write!(f, "vec<{elem}, {lanes}>"),
            Kind::Atomic(t) => return write!(f, "atomic<{t}>"),
            Kind::Device(t) => return write!(f, "device<{t}>"),
            Kind::Struct(n) => return f.write_str(&n),
        };
        f.write_str(simple)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interning_dedups_and_displays() {
        let a = Type::tensor(Type::F32, vec![Dim::Fixed(2), Dim::Dyn], Storage::Heap);
        let b = Type::tensor(Type::F32, vec![Dim::Fixed(2), Dim::Dyn], Storage::Heap);
        assert_eq!(a, b);
        assert_eq!(a.to_string(), "tensor<f32, [2, ?]>");
        assert_eq!(Type::ptr(Type::U32, true).to_string(), "*volatile u32");
        assert_eq!(Type::from_name("int8"), Some(Type::I8));
    }

    #[test]
    fn classification() {
        assert!(Type::F16.is_float() && Type::F16.is_half() && !Type::F32.is_half());
        assert!(Type::U8.is_int() && !Type::U8.is_signed());
        assert_eq!(Type::BF16.scalar_size(), Some(2));
        assert_eq!(static_len(&[Dim::Fixed(3), Dim::Fixed(4)]), Some(12));
        assert_eq!(static_len(&[Dim::Fixed(3), Dim::Dyn]), None);
    }
}
