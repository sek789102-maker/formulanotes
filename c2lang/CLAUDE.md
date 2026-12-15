# C// (C-Slash-Slash) — Project Rules & Architecture

C// is a systems programming language (source extension `.c2`) whose single overriding
goal is **extreme performance** for AI workloads and direct hardware control — on par
with or faster than C++ and CUDA. Every design decision is judged first by its runtime cost.

## Non-negotiable rules

1. **Compiler language: Rust.** The compiler binary is called `c2c`.
2. **No file may exceed 400 lines.** This applies to every source file (Rust, tests,
   examples). When a file approaches the limit, split it into a sub-module.
   Check with: `find src tests -name '*.rs' | xargs wc -l | sort -n`.
3. **Clear module boundaries.** Each compiler stage lives in its own module and only
   talks to neighbours through the data types in `token.rs` / `ast.rs`.
4. **Zero-overhead generated code.** The emitted C++ must never introduce costs the
   programmer did not write: no garbage collector, no reference counting, no hidden heap
   allocation, no RTTI, no exceptions, no virtual dispatch, no iostreams.
5. **Static typing only.** Every expression has a type known at compile time. No implicit
   numeric conversions between variables; use explicit `as` casts. Untyped numeric
   literals adapt to the type their context expects.
6. Errors are reported with `file:line:col`, the source line and a caret — never panic on
   bad user input.
7. Every language feature ships with an example in `examples/` and a test in `tests/`.

## Architecture (Phase 1: high-performance transpiler)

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
| `src/ast.rs`         | AST node definitions and the `Type` enum                       |
| `src/parser.rs`      | Tokens → AST (recursive descent + precedence climbing)        |
| `src/sema.rs`        | Name resolution, type inference/checking, mutability checks   |
| `src/codegen.rs`     | Typed AST → C++20 source                                       |
| `src/runtime.rs`     | Header-only C++ runtime prelude embedded in generated code     |
| `src/driver.rs`      | Pipeline orchestration and invocation of the host C++ compiler |
| `src/diagnostics.rs` | Compiler error type and pretty printing                        |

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
- Host compiler: `$CXX` if set, else `clang++`, else `g++`, invoked with
  `-std=c++20 -O3 -march=native -fno-exceptions -fno-rtti`.

## Roadmap
- **Phase 1 (current, v0.1):** transpiler to C++20 — variables, arithmetic, print.
- Phase 1.x: functions, control flow, structs, fixed-size arrays, tensors/SIMD intrinsics.
- **Phase 2:** native backend through LLVM IR / MLIR (dialects for tensors & GPU),
  CUDA/PTX and other accelerator targets.

## Workflow
- Build: `cargo build --release`
- Test: `cargo test` (integration tests compile and run real `.c2` programs)
- Run an example: `cargo run --release -- run examples/hello.c2` (expected output: `tests/expected/hello.out`)
- Inspect generated C++: `cargo run -- emit examples/hello.c2`
