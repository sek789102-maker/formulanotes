//! The C// type system: native scalars plus statically shaped, contiguous tensors.

use std::fmt;

/// Maximum tensor rank supported by v0.2.
pub const MAX_RANK: usize = 4;

/// Every type maps 1:1 onto a native machine representation. `Type` is `Copy` so the
/// type checker can pass it around freely; tensor shapes are stored inline.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Type {
    I8,
    I16,
    I32,
    I64,
    U8,
    U16,
    U32,
    U64,
    F32,
    F64,
    Bool,
    Str,
    Tensor(TensorType),
}

/// Numeric element types a tensor may hold (index = `TensorType::elem_idx`).
const ELEMS: [Type; 10] = [
    Type::I8,
    Type::I16,
    Type::I32,
    Type::I64,
    Type::U8,
    Type::U16,
    Type::U32,
    Type::U64,
    Type::F32,
    Type::F64,
];

/// `tensor<T, [D0, D1, ...]>`: a fixed-shape, row-major, contiguous block of `T`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TensorType {
    elem_idx: u8,
    rank: u8,
    dims: [u64; MAX_RANK],
}

impl TensorType {
    /// Returns `None` if `elem` is not numeric or the rank is not in `1..=MAX_RANK`.
    pub fn new(elem: Type, dims: &[u64]) -> Option<TensorType> {
        let elem_idx = ELEMS.iter().position(|t| *t == elem)? as u8;
        if dims.is_empty() || dims.len() > MAX_RANK {
            return None;
        }
        let mut stored = [0; MAX_RANK];
        stored[..dims.len()].copy_from_slice(dims);
        Some(TensorType { elem_idx, rank: dims.len() as u8, dims: stored })
    }

    pub fn elem(&self) -> Type {
        ELEMS[self.elem_idx as usize]
    }

    pub fn dims(&self) -> &[u64] {
        &self.dims[..self.rank as usize]
    }

    /// Total number of elements, or `None` on overflow.
    pub fn len(&self) -> Option<u64> {
        self.dims().iter().try_fold(1u64, |acc, d| acc.checked_mul(*d))
    }

    /// Row-major strides: stride[k] = product of dims after k.
    pub fn strides(&self) -> Vec<u64> {
        let dims = self.dims();
        (0..dims.len()).map(|k| dims[k + 1..].iter().product()).collect()
    }
}

impl Type {
    pub fn from_name(name: &str) -> Option<Type> {
        Some(match name {
            "i8" => Type::I8,
            "i16" => Type::I16,
            "i32" => Type::I32,
            "i64" => Type::I64,
            "u8" => Type::U8,
            "u16" => Type::U16,
            "u32" => Type::U32,
            "u64" => Type::U64,
            "f32" => Type::F32,
            "f64" => Type::F64,
            "bool" => Type::Bool,
            "str" => Type::Str,
            _ => return None,
        })
    }

    pub fn is_int(self) -> bool {
        matches!(
            self,
            Type::I8 | Type::I16 | Type::I32 | Type::I64 | Type::U8 | Type::U16 | Type::U32 | Type::U64
        )
    }

    pub fn is_signed(self) -> bool {
        matches!(self, Type::I8 | Type::I16 | Type::I32 | Type::I64)
    }

    pub fn is_float(self) -> bool {
        matches!(self, Type::F32 | Type::F64)
    }

    pub fn is_numeric(self) -> bool {
        self.is_int() || self.is_float()
    }

    /// Size in bytes of one value (tensors: the whole contiguous buffer, `None` on overflow).
    pub fn byte_size(self) -> Option<u64> {
        Some(match self {
            Type::I8 | Type::U8 | Type::Bool => 1,
            Type::I16 | Type::U16 => 2,
            Type::I32 | Type::U32 | Type::F32 => 4,
            Type::I64 | Type::U64 | Type::F64 => 8,
            Type::Str => 16,
            Type::Tensor(t) => return t.len()?.checked_mul(t.elem().byte_size()?),
        })
    }
}

impl fmt::Display for Type {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let name = match self {
            Type::I8 => "i8",
            Type::I16 => "i16",
            Type::I32 => "i32",
            Type::I64 => "i64",
            Type::U8 => "u8",
            Type::U16 => "u16",
            Type::U32 => "u32",
            Type::U64 => "u64",
            Type::F32 => "f32",
            Type::F64 => "f64",
            Type::Bool => "bool",
            Type::Str => "str",
            Type::Tensor(t) => {
                let dims: Vec<String> = t.dims().iter().map(u64::to_string).collect();
                return write!(f, "tensor<{}, [{}]>", t.elem(), dims.join(", "));
            }
        };
        f.write_str(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tensor_shape_math() {
        let t = TensorType::new(Type::F32, &[2, 3, 4]).unwrap();
        assert_eq!(t.len(), Some(24));
        assert_eq!(t.strides(), vec![12, 4, 1]);
        assert_eq!(Type::Tensor(t).to_string(), "tensor<f32, [2, 3, 4]>");
    }

    #[test]
    fn tensor_rejects_bad_elements_and_ranks() {
        assert!(TensorType::new(Type::Bool, &[4]).is_none());
        assert!(TensorType::new(Type::F32, &[]).is_none());
        assert!(TensorType::new(Type::F32, &[1, 1, 1, 1, 1]).is_none());
    }
}
