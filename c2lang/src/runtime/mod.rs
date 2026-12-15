//! The header-only C++ runtime embedded at the top of every generated translation unit.
//!
//! Constraints: no exceptions, no RTTI, no iostreams; heap memory only for objects the
//! program owns (dynamic tensors, device buffers, the thread pool's workers).
//! Sections: `core` (print, half floats, checks, hardware simulation), `pool` (persistent
//! thread pool), `tensor` (storage, views, slicing, I/O), `gemm`, `nn`, `gpu`.

mod core;
mod gemm;
mod gpu;
mod nn;
mod pool;
mod tensor;

/// Builds the prelude. `cuda` selects the CUDA flavour of the GPU section.
pub fn prelude(cuda: bool) -> String {
    let mut s = String::with_capacity(64 * 1024);
    s.push_str("// ---- C// runtime prelude (v0.3) ----\n");
    s.push_str(core::CORE);
    s.push_str(pool::POOL);
    s.push_str(tensor::TENSOR);
    s.push_str(gemm::GEMM);
    s.push_str(nn::NN);
    s.push_str(if cuda { gpu::GPU_CUDA } else { gpu::GPU_EMU });
    s.push_str("// ---- end prelude ----\n");
    s
}
