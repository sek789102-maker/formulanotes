//! The C++ runtime prelude embedded at the top of every generated translation unit.
//!
//! Design constraints: header-only, `noexcept`, no heap allocation, no iostreams.
//! Number formatting uses `std::to_chars` (shortest round-trip for floats), writing
//! through stdio's buffer, so `print` costs about as much as a hand-written `fwrite`.
//!
//! Tensors are plain aggregates (`alignas(64) T data[N]`): contiguous, cache-line aligned
//! for full-width SIMD loads, no header, no indirection, no heap.
//!
//! The `std::thread` parallel fallback is used only when the program was compiled without
//! an OpenMP runtime; it statically partitions the range into one chunk per thread.

pub const PRELUDE: &str = r#"// ---- C// runtime prelude (v0.2) ----
#include <algorithm>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <string_view>
#include <thread>

namespace c2rt {
[[gnu::always_inline]] inline void write(const char* s, std::size_t n) noexcept {
    std::fwrite(s, 1, n, stdout);
}
[[gnu::always_inline]] inline void put_str(std::string_view s) noexcept { write(s.data(), s.size()); }
[[gnu::always_inline]] inline void put_bool(bool v) noexcept { v ? write("true", 4) : write("false", 5); }
inline void put_i(long long v) noexcept {
    char b[24];
    auto r = std::to_chars(b, b + sizeof b, v);
    write(b, static_cast<std::size_t>(r.ptr - b));
}
inline void put_u(unsigned long long v) noexcept {
    char b[24];
    auto r = std::to_chars(b, b + sizeof b, v);
    write(b, static_cast<std::size_t>(r.ptr - b));
}
template <class F>
inline void put_f(F v) noexcept {
    char b[64];
    auto r = std::to_chars(b, b + sizeof b, v);
    auto n = static_cast<std::size_t>(r.ptr - b);
    bool integral_looking = true;
    for (std::size_t i = 0; i < n; ++i) {
        char c = b[i];
        if (c == '.' || c == 'e' || c == 'n' || c == 'i') integral_looking = false;
    }
    write(b, n);
    if (integral_looking) write(".0", 2);  // keep floats visibly floats: 3.0, not 3
}

// ---- tensors ----
template <class T, std::size_t N>
struct Tensor {
    alignas(64) T data[N];
};

// ---- timing & threads ----
inline double now() noexcept {
    using clock = std::chrono::steady_clock;
    return std::chrono::duration<double>(clock::now().time_since_epoch()).count();
}
constexpr unsigned kMaxChunks = 256;
/// Worker count: $OMP_NUM_THREADS if set (as OpenMP does), else the hardware threads.
inline std::int64_t threads() noexcept {
    static const std::int64_t n = [] {
        if (const char* env = std::getenv("OMP_NUM_THREADS")) {
            long v = std::strtol(env, nullptr, 10);
            if (v > 0) return static_cast<std::int64_t>(v);
        }
        unsigned hw = std::thread::hardware_concurrency();
        return static_cast<std::int64_t>(hw ? hw : 1);
    }();
    return n;
}

// ---- std::thread parallel-for fallback ----
template <class T>
struct Partials {
    T slot[kMaxChunks];
};
template <class I>
inline unsigned chunk_count(I lo, I hi) noexcept {
    if (!(lo < hi)) return 0;
    auto n = static_cast<unsigned long long>(hi - lo);
    auto t = static_cast<unsigned long long>(std::min<std::int64_t>(threads(), kMaxChunks));
    return static_cast<unsigned>(n < t ? n : t);
}
/// Runs f(chunk, begin, end) for `chunks` contiguous, near-equal sub-ranges of [lo, hi):
/// chunk 0 on the calling thread, the rest on worker threads.
template <class I, class F>
inline void parallel_chunks(I lo, I hi, unsigned chunks, F&& f) {
    if (chunks == 0) return;
    if (chunks == 1) {
        f(0u, lo, hi);
        return;
    }
    const auto n = static_cast<unsigned long long>(hi - lo);
    const auto base = n / chunks, rem = n % chunks;
    auto bounds = [&](unsigned k, I& b, I& e) {
        const auto off = k * base + std::min<unsigned long long>(k, rem);
        b = static_cast<I>(lo + static_cast<I>(off));
        e = static_cast<I>(b + static_cast<I>(base + (k < rem ? 1 : 0)));
    };
    std::thread workers[kMaxChunks];
    for (unsigned k = 1; k < chunks; ++k) {
        I b, e;
        bounds(k, b, e);
        workers[k] = std::thread([&f, k, b, e] { f(k, b, e); });
    }
    I b0, e0;
    bounds(0, b0, e0);
    f(0u, b0, e0);
    for (unsigned k = 1; k < chunks; ++k) workers[k].join();
}
}  // namespace c2rt
// ---- end prelude ----
"#;
