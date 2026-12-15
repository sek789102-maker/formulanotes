//! The C++ runtime prelude embedded at the top of every generated translation unit.
//!
//! Design constraints: header-only, `noexcept`, no heap allocation, no iostreams.
//! Number formatting uses `std::to_chars` (shortest round-trip for floats), writing
//! through stdio's buffer, so `print` costs about as much as a hand-written `fwrite`.

pub const PRELUDE: &str = r#"// ---- C// runtime prelude (v0.1) ----
#include <charconv>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <limits>
#include <string_view>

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
}  // namespace c2rt
// ---- end prelude ----
"#;
