# C// (C-Slash-Slash) — Project Rules & Architecture

C// is a systems programming language (source extension `.c2`) whose single overriding
goal is **extreme performance** for AI workloads and direct hardware control — on par
with or faster than C++ and CUDA. Every design decision is judged first by its runtime cost.

## Non-negotiable rules

1. **Compiler language: Rust.** The compiler binary is called `c2c`. No external crates.
2. **No file may exceed 400 lines.** This applies to every source file (Rust, tests,
   examples). When a file approaches the limit, split it into a sub-module.
   Check with: `find src tests examples -type f | xargs wc -l | sort -n`.
3. **Clear module boundaries.** Each compiler stage lives in its own module and only
   talks to neighbours through the data types in `token.rs` / `ast.rs` / `types.rs` /
   `ir/`.
4. **Zero-overhead generated code.** The emitted C++ must never introduce costs the
   programmer did not write: no garbage collector, no reference counting, no RTTI, no
   exceptions, no virtual dispatch, no iostreams. Heap memory exists only where the
   program asks for it (dynamic tensors, device buffers) and is owned (RAII).
5. **Static typing only.** Every expression has a type known at compile time. No implicit
   numeric conversions between variables; use explicit `as` casts. Untyped numeric
   literals adapt to the type their context expects.
6. Errors are reported with `file:line:col`, the source line and a caret — never panic on
   bad user input. Generated C++ carries `#line` directives back to the `.c2` source.
7. Every language feature ships with an example in `examples/` and a test in `tests/`.
8. **Parallel code must be race-free by construction.** Sema rejects writes to shared
   scalars inside `parallel for` / `simd for` unless they are declared in `reduce(...)`
   (atomics are exempt). All parallel backends must give identical results.
9. `cargo test` and `cargo clippy --all-targets` must be clean before every commit.

## Architecture (v0.3)

```
 main.c2 + imports ─► Lexer ─► Parser ─► AST ─► Sema ─► typed AST
                       (driver: module loader, source map)        │
                                                                   ├─ scalar code ─────────┐
                                                                   └─ tensor expressions   │
                                                                       ─► C// IR (graph)    │
                                                                       ─► fusion pass       │
                                                                       ─► kernels ──────────┤
                                                                                            ▼
                                            Codegen ─► C++20 (CPU)  or  CUDA C++ (.cu, --target cuda)
                                                │
                     g++ / clang++ -O3 -march=native  (or nvcc)  ─► native binary
```

| Module             | Responsibility                                                        |
|--------------------|-----------------------------------------------------------------------|
| `src/main.rs`      | CLI (`build / run / emit`, flags)                                     |
| `src/driver.rs`    | Module loading (`import`), pipeline, host compiler & backend choice    |
| `src/source.rs`    | Source map: file table used by spans, diagnostics and `#line`          |
| `src/token.rs`     | Tokens and spans (`file:line:col`)                                     |
| `src/lexer/`       | Source text → tokens                                                  |
| `src/types.rs`     | Interned, `Copy` type handles (`Type`) and `Kind` (scalars, tensors, pointers, vec, atomic, device, struct) |
| `src/ast.rs`       | Syntax tree: items (fn, struct, extern, const, import), statements, expressions, syntactic `TypeExpr` |
| `src/parser/`      | Tokens → AST (recursive descent, precedence climbing)                  |
| `src/sema/`        | Name/type resolution, type checking, ownership (moves), mutability, race checks, return analysis |
| `src/ir/`          | Tensor-expression IR: lowering from typed AST, kernel fusion          |
| `src/codegen/`     | Typed AST + fused kernels → C++20 / CUDA source                        |
| `src/runtime/`     | Header-only C++ runtime embedded in the output (print, f16/bf16, thread pool, tensors, GEMM micro-kernel, NN ops, GPU emulation) |
| `src/diagnostics.rs` | Error type and rendering                                             |

### Language surface (v0.3)
- **Items:** `fn`, `inline fn`, `@kernel fn`, `struct`, `const`, `import "file.c2";`,
  `extern "C" fn name(...) -> T;`. Top-level statements of the main file form `main`.
- **Statements:** `let`/`var`, assignment (`= += -= *= /= %= &= |= ^= <<= >>=`),
  `if / else if / else`, `while`, `for` / `simd for` / `parallel for` (+ `reduce`),
  `break`, `continue`, `return`, `launch k[grid, block](args);`, calls, `print`.
- **Types:** `i8..i64 u8..u64 f16 bf16 f32 f64 bool str`, `tensor<T, [d, ?, N]>`,
  `*T`, `*volatile T`, `&T` / `&mut T` (parameters), `vec<T, N>`, `atomic<T>`,
  `device<T>`, structs. `int8` is an alias of `i8`.
- **Tensors:** fully static shapes are inline storage (`static` at top level); any `?`
  dimension makes a heap tensor (owned, move-only, freed by RAII). Slices `x[a..b, :]`
  and `transpose(x)` are zero-copy views. Tensor expressions: `@`, broadcasting
  `+ - * /`, `relu gelu exp tanh sqrt sigmoid softmax layernorm sum transpose`, `as` casts.

### Codegen & runtime principles
- Scalars map 1:1 to native types; `f16` → `_Float16`, `bf16` → `__bf16`.
- Names: variables `v_`, fields `m_`, functions `f_`, structs `s_`, temporaries `c2_`.
- Ownership: heap tensors / device buffers are C++ move-only RAII types; sema rejects
  use-after-move and moves out of loops. Views are non-owning (no lifetime checking yet).
- `extern "C"` functions are bound by symbol name with `__asm__` labels, so their C//
  signatures can never conflict with C++ headers.
- **IR & fusion:** every tensor expression is lowered to a graph; the fusion pass anchors
  at most one matmul per kernel and folds all surrounding elementwise ops (bias add,
  activation, casts, broadcasting) into its epilogue, so `relu(x @ w + b)` is one pass
  over the output. Pure elementwise trees become one loop nest. Row ops (softmax,
  layernorm, sum) are kernel boundaries.
- **GEMM:** packed, register-blocked micro-kernel on GCC/Clang vector extensions (16-lane
  f32 on AVX-512), f16/bf16/i8 inputs converted while packing, f32/i32 accumulation,
  fused epilogue at store time, parallel over output tiles.
- **Threads:** a persistent thread pool (workers park on a condition variable after a
  short spin) runs `parallel for`, GEMM, NN ops and emulated GPU launches. `--openmp`
  switches `parallel for` to OpenMP when the compiler supports it.
- **GPU:** `@kernel fn` + `launch` + `device<T>` (`device_alloc`, `to_device`,
  `to_host`). Default target emulates the grid on the CPU thread pool; `--target cuda`
  emits CUDA C++ (`__global__`, `<<<>>>`, `cudaMalloc`/`cudaMemcpy`) for `nvcc`.
- `--debug`: runtime bounds checks on every tensor index (with `.c2` line numbers),
  `-O1 -g`. Release: unchecked indexing.
- Host compiler flags: `-std=c++20 -O3 -march=native -fno-exceptions -fno-rtti -pthread
  -fopenmp-simd -ffp-contract=fast` (FMA contraction, as nvcc does by default).
- Signed overflow and division by zero follow C++ semantics (undefined). Arithmetic on
  `i8/i16/u8/u16/f16/bf16` is cast back to the operand type after every operation.

### Semantics decisions (v0.3)
- `x = expr` on a tensor writes elements into `x`'s existing storage (with broadcasting);
  it never re-binds. Hence a moved-from heap tensor cannot be revived by assignment
  (owning structs and device buffers can). `x op= v` is computed in place.
- If the right-hand side reads the destination (`x = transpose(x)`, `x = x @ w`), the
  result goes through a temporary first.
- In a fused `matmul + elementwise` expression the matmul fixes the output shape; other
  operands must broadcast into it (checked at compile time for static shapes, at run time
  otherwise). Dynamic shape mismatches abort with `file:line: runtime error: ...`.
- Views may not be created from temporaries (`f()[0..2]` is a compile error).
- `@kernel` functions may use scalars, pointers, `device<T>` indexing, kernel builtins
  and `extern "C"` calls; no tensors, `print` or nested parallel loops.
- GELU / sigmoid / softmax use a vectorizable `exp` (relative error ~2e-7);
  the scalar `exp`, `tanh`, ... builtins call libm.

### Measured (4-core Xeon @ 2.1 GHz, AVX-512, clang++ 18)
- `a @ b` 1024³ f32: ~230 GFLOP/s (hand-written parallel+simd loops: ~33 GFLOP/s).
- `examples/transformer_hw_control.c2` (seq 128, d 256, 8 heads, FFN 1024, f32 attention
  + f16 FFN): ~1.7 ms per block, ~125 GFLOP/s.
- ThreadSanitizer (g++) is clean on the pool, GEMM, NN ops and the emulated GPU grid.

## Roadmap
- v0.1: variables, arithmetic, print. v0.2: static tensors, simd/parallel loops.
- **v0.3 (current, done):** full core language, pointers/volatile/atomics/FFI/IO,
  f16/bf16, dynamic tensors & views, tensor IR with fusion, GEMM micro-kernel, thread
  pool, GPU kernel syntax (CPU emulation + CUDA emission), transformer example.
- Next: lifetime checking for views, generics, autodiff, LLVM/MLIR native backend,
  real-GPU CI, tensor-core / AMX kernels.

## Workflow
- Build: `cargo build --release`; test: `cargo test`; lint: `cargo clippy --all-targets`
- Run: `cargo run --release -- run examples/hello.c2`
- Examples: `hello`, `lang_tour` (+ `lib/geometry.c2`), `tensor_ops`, `gpu_saxpy`;
  benchmarks: `ai_bench`, `transformer_hw_control`. Expected outputs: `tests/expected/`.
- Tests: unit tests next to each module (`lexer/tests.rs`, `parser/tests.rs`,
  `sema/tests/`, `ir/tests.rs`, `codegen/tests.rs`); end-to-end in `tests/*.rs`.
- Inspect output: `c2c emit file.c2` (C++), `c2c emit --target cuda`, `c2c emit --ir` (fusion plan)
