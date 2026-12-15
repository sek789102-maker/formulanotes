# C// (C-Slash-Slash) — Project Rules & Architecture

C// is a systems programming language (source extension `.c2`) whose single overriding
goal is **extreme performance** for AI workloads and direct hardware control — on par
with or faster than C++ and CUDA. Every design decision is judged first by its runtime cost.

## Non-negotiable rules

1. **Compiler language: Rust.** The compiler binary is called `c2c`.
2. **No file may exceed 400 lines.** This applies to every source file (Rust, tests,
   examples). When a file approaches the limit, split it into a sub-module.
   Check with: `find src tests examples -type f | xargs wc -l | sort -n`.
3. **Clear module boundaries.** Each compiler stage lives in its own module and only
   talks to neighbours through the data types in `token.rs` / `ast.rs` / `types.rs`.
4. **Zero-overhead generated code.** The emitted C++ must never introduce costs the
   programmer did not write: no garbage collector, no reference counting, no hidden heap
   allocation, no RTTI, no exceptions, no virtual dispatch, no iostreams.
5. **Static typing only.** Every expression has a type known at compile time. No implicit
   numeric conversions between variables; use explicit `as` casts. Untyped numeric
   literals adapt to the type their context expects.
6. Errors are reported with `file:line:col`, the source line and a caret — never panic on
   bad user input.
7. Every language feature ships with an example in `examples/` and a test in `tests/`.
8. **Parallel code must be race-free by construction.** Sema rejects writes to shared
   scalars inside `parallel for` / `simd for` unless they are declared in `reduce(...)`.
   Both parallel backends (OpenMP and the `std::thread` fallback) must give identical
   results; `tests/parallel.rs` runs every program under both.

## Architecture (high-performance transpiler, v0.2)

```
 .c2 source ─► Lexer ─► Parser ─► AST ─► Sema (type check) ─► Codegen ─► C++20
                                                                           │
                                       g++ / clang++  -O3 -march=native ◄──┘
                                                 │
                                           native binary
```

| Module               | Responsibility                                                 |
|----------------------|----------------------------------------------------------------|
| `src/main.rs`        | CLI (`c2c build / run / emit`) and argument parsing            |
| `src/token.rs`       | Token kinds and source spans                                   |
| `src/lexer.rs`       | Source text → tokens                                           |
| `src/types.rs`       | `Type` enum: scalars + `TensorType` (shape stored inline, Copy) |
| `src/ast.rs`         | AST nodes: expressions, places, statements, `ForLoop`         |
| `src/parser/`        | `mod.rs` statements & types, `expr.rs` precedence climbing    |
| `src/sema/`          | `mod.rs` scopes, decls, loops, race checks; `expr.rs` typing   |
| `src/codegen/`       | `mod.rs` stmts/decls/print, `expr.rs` exprs, `loops.rs` loops  |
| `src/runtime.rs`     | Header-only C++ runtime prelude embedded in generated code     |
| `src/driver.rs`      | Pipeline, host C++ compiler choice, OpenMP detection           |
| `src/diagnostics.rs` | Compiler error type and pretty printing                        |

## Language (v0.2)
```
let x: i64 = 1;  var y = 2.5;                      // immutable / mutable, inferred types
var m: tensor<f32, [512, 512]>;                    // zero-filled, contiguous, row-major
let v: tensor<i32, [3]> = [1, 2, 3];               // flat row-major literal
m[i, j] += v[0] as f32;                            // unchecked indexing (constants checked)
for i in 0..n { ... }                              // sequential, end exclusive
simd for j in 0..n reduce(+: s) { ... }            // vectorized, one thread
parallel for i in 0..n reduce(+: s, *: p) { ... }  // all cores
print("t =", now(), threads(), sqrt(x), max(a, b));
```
Builtins: `now threads sqrt exp log tanh sin cos round floor ceil abs min max`.
Nesting: `simd for` may sit inside `parallel for`; no other parallel/SIMD nesting.
Tensors: numeric elements, rank 1..=4, static shape. Top-level tensors get static
storage (no stack limit, no heap); block-local tensors live on the stack (≤ 256 KiB).

### Codegen principles
- C// `i8..i64 / u8..u64 / f32 / f64 / bool` map 1:1 to `<cstdint>` / native C++ types.
- `let` → `const` local (lets the optimizer constant-fold); `var` → mutable local.
- `print(...)` is lowered at compile time to type-specialised writes (`std::to_chars` +
  `fwrite`, no format-string parsing, no runtime type dispatch). Adjacent constant text is
  merged into one write. Floats print as shortest round-trip (`3.0`, `0.1`).
- Integer types narrower than `int` are truncated back after arithmetic so `i8/u8/i16/u16`
  wrap at their declared width despite C++ integer promotion.
- Signed overflow and division by zero follow C++ semantics (undefined) — this is a
  deliberate performance trade-off, as in C/C++.
- `tensor<T, [d...]>` → `c2rt::Tensor<T, N>`: `alignas(64) T data[N]`, nothing else.
  `t[i, j]` → `t.data[i * stride0 + j]` with strides as compile-time constants.
- `simd for` → `#pragma omp simd [reduction]` (only needs `-fopenmp-simd`, always on).
- `parallel for` → both `#pragma omp parallel for schedule(static) [reduction]` (under
  `#if defined(_OPENMP)`) and a `c2rt::parallel_chunks` std::thread fallback with
  per-chunk partials combined in order (deterministic).
- Host compiler: `--cxx`, else `$CXX`, else `clang++`, else `g++`, invoked with
  `-std=c++20 -O3 -march=native -fno-exceptions -fno-rtti -pthread -fopenmp-simd`.
  If the program has a `parallel for` and no compiler was chosen explicitly, the first
  candidate that can link OpenMP is used (`-fopenmp`); otherwise the fallback.
  `--no-openmp` forces the fallback. Thread count: `$OMP_NUM_THREADS` or all hardware threads.

## Roadmap
- v0.1: transpiler to C++20 — variables, arithmetic, print.
- **v0.2 (current):** `tensor<T, [dims]>`, `for` / `simd for` / `parallel for`,
  reductions, timing & math builtins, `examples/ai_bench.c2`.
- Next: functions, `if`/`while`, structs, whole-tensor ops (`matmul`, elementwise),
  cache-tiled kernels, optional runtime bounds checks (`--debug`).
- Later: native backend through LLVM IR / MLIR (tensor & GPU dialects), CUDA/PTX and
  other accelerator targets.

## Workflow
- Build: `cargo build --release`
- Test: `cargo test` (integration tests compile and run real `.c2` programs)
- Run an example: `cargo run --release -- run examples/hello.c2` (expected output: `tests/expected/hello.out`)
- Benchmark: `cargo run --release -- run examples/ai_bench.c2` (checksums are verified
  in `tests/parallel.rs`; timings vary by machine)
- Inspect generated C++: `cargo run -- emit examples/hello.c2`
