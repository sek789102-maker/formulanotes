//! Tensor storage: inline `Fixed` (static shape), owned `Heap` (move-only RAII) and
//! non-owning strided `View`; slicing, broadcasting, copies, reductions and file I/O.

pub const TENSOR: &str = r#"
namespace c2rt {
using i64 = std::int64_t;

template <class T, int R>
struct View {
    T* d;
    i64 n[R];
    i64 s[R];
};

template <class T, i64... D>
struct Fixed {
    static constexpr int R = sizeof...(D);
    static constexpr i64 N = (D * ...);
    alignas(64) T d[N];
};

inline void* alloc_bytes(i64 bytes) noexcept {
    std::size_t sz = (static_cast<std::size_t>(bytes > 0 ? bytes : 1) + 63) & ~std::size_t(63);
    void* p = std::aligned_alloc(64, sz);
    if (!p) fail("<runtime>", 0, "out of memory", bytes, 0);
    return p;
}

template <class T, int R>
struct Heap {
    T* d = nullptr;
    i64 n[R] = {};
    Heap() = default;
    explicit Heap(const i64 (&dims)[R]) noexcept {
        i64 total = 1;
        for (int k = 0; k < R; ++k) {
            if (dims[k] < 0) fail("<runtime>", 0, "negative tensor dimension", dims[k], 0);
            n[k] = dims[k];
            total *= dims[k];
        }
        d = static_cast<T*>(alloc_bytes(total * static_cast<i64>(sizeof(T))));
    }
    Heap(const Heap&) = delete;
    Heap& operator=(const Heap&) = delete;
    Heap(Heap&& o) noexcept : d(o.d) {
        for (int k = 0; k < R; ++k) n[k] = o.n[k], o.n[k] = 0;
        o.d = nullptr;
    }
    Heap& operator=(Heap&& o) noexcept {
        if (this != &o) {
            std::free(d);
            d = o.d;
            o.d = nullptr;
            for (int k = 0; k < R; ++k) n[k] = o.n[k], o.n[k] = 0;
        }
        return *this;
    }
    ~Heap() { std::free(d); }
    i64 size() const noexcept {
        i64 t = 1;
        for (int k = 0; k < R; ++k) t *= n[k];
        return t;
    }
};

template <class T, int R>
inline View<T, R> view(const View<T, R>& v) noexcept { return v; }
template <class T, int R>
inline View<T, R> view(const Heap<T, R>& h) noexcept {
    View<T, R> v;
    v.d = h.d;
    i64 st = 1;
    for (int k = R - 1; k >= 0; --k) v.n[k] = h.n[k], v.s[k] = st, st *= h.n[k];
    return v;
}
template <class T, i64... D>
inline View<T, sizeof...(D)> view(const Fixed<T, D...>& f) noexcept {
    constexpr int R = sizeof...(D);
    View<T, R> v;
    v.d = const_cast<T*>(f.d);
    const i64 dims[R] = {D...};
    i64 st = 1;
    for (int k = R - 1; k >= 0; --k) v.n[k] = dims[k], v.s[k] = st, st *= dims[k];
    return v;
}

template <class T, int R>
inline i64 numel(const View<T, R>& v) noexcept {
    i64 t = 1;
    for (int k = 0; k < R; ++k) t *= v.n[k];
    return t;
}
template <class T, int R>
inline bool contiguous(const View<T, R>& v) noexcept {
    i64 st = 1;
    for (int k = R - 1; k >= 0; --k) {
        if (v.n[k] != 1 && v.s[k] != st) return false;
        st *= v.n[k];
    }
    return true;
}
template <class X>
inline i64 dim(const X& x, int axis) noexcept { return view(x).n[axis]; }

/// Slice spec per input axis: {kind (0 = index, 1 = range), lo, hi (-1 = end)}.
template <int R>
struct Spec {
    i64 a[3 * R];
};
template <int RO, class T, int R>
inline View<T, RO> slice(View<T, R> v, const Spec<R>& sp, const char* file, int line) noexcept {
    View<T, RO> o;
    o.d = v.d;
    int k = 0;
    for (int ax = 0; ax < R; ++ax) {
        i64 kind = sp.a[3 * ax], lo = sp.a[3 * ax + 1], hi = sp.a[3 * ax + 2];
        if (kind == 0) {
            if (lo < 0 || lo >= v.n[ax]) fail(file, line, "index out of bounds", lo, v.n[ax]);
            o.d += lo * v.s[ax];
        } else {
            if (hi < 0) hi = v.n[ax];
            if (lo < 0 || hi > v.n[ax] || lo >= hi) fail(file, line, "slice out of range", lo, hi);
            o.d += lo * v.s[ax];
            o.n[k] = hi - lo;
            o.s[k] = v.s[ax];
            ++k;
        }
    }
    return o;
}
template <class T>
inline View<T, 2> transpose(View<T, 2> v) noexcept {
    std::swap(v.n[0], v.n[1]);
    std::swap(v.s[0], v.s[1]);
    return v;
}

/// Broadcasts `v` to the rank-RO shape `out` (stride 0 on stretched axes).
template <int RO, class T, int R>
inline View<T, RO> bcast(const View<T, R>& v, const i64 (&out)[RO], const char* file, int line) noexcept {
    View<T, RO> o;
    o.d = v.d;
    for (int k = 0; k < RO; ++k) {
        int src = k - (RO - R);
        if (src < 0) {
            o.n[k] = out[k], o.s[k] = 0;
        } else if (v.n[src] == out[k]) {
            o.n[k] = out[k], o.s[k] = v.s[src];
        } else if (v.n[src] == 1) {
            o.n[k] = out[k], o.s[k] = 0;
        } else {
            fail(file, line, "shape mismatch in tensor expression", v.n[src], out[k]);
        }
    }
    return o;
}
/// Folds operand shape `n` (rank R) into the broadcast result `out` (rank RO).
template <int RO, int R>
inline void bshape(i64 (&out)[RO], const i64 (&n)[R], const char* file, int line) noexcept {
    for (int k = 0; k < R; ++k) {
        i64& o = out[k + (RO - R)];
        if (o == 1 || o == -1) o = n[k];
        else if (n[k] != 1 && n[k] != o) fail(file, line, "shapes cannot be broadcast together", o, n[k]);
    }
}
template <int R>
inline void check_dims(const i64 (&n)[R], const i64 (&want)[R], const char* file, int line) noexcept {
    for (int k = 0; k < R; ++k)
        if (want[k] >= 0 && n[k] != want[k]) fail(file, line, "tensor shape does not match the declared type", n[k], want[k]);
}

/// Elementwise copy (with conversion) between views of equal shape.
template <class D, class S, int R>
inline void copy(View<D, R> dst, View<S, R> src) noexcept {
    if constexpr (R == 1) {
        for (i64 i = 0; i < dst.n[0]; ++i) dst.d[i * dst.s[0]] = static_cast<D>(src.d[i * src.s[0]]);
    } else {
        for (i64 i = 0; i < dst.n[0]; ++i) {
            View<D, R - 1> a;
            View<S, R - 1> b;
            a.d = dst.d + i * dst.s[0];
            b.d = src.d + i * src.s[0];
            for (int k = 1; k < R; ++k) a.n[k - 1] = dst.n[k], a.s[k - 1] = dst.s[k], b.n[k - 1] = src.n[k], b.s[k - 1] = src.s[k];
            copy(a, b);
        }
    }
}
template <class T, int R>
inline Heap<T, R> to_heap(Heap<T, R>&& h) noexcept { return std::move(h); }
template <class X>
inline auto to_heap(const X& x) noexcept {
    auto v = view(x);
    using T = std::remove_pointer_t<decltype(v.d)>;
    constexpr int R = sizeof(v.n) / sizeof(i64);
    Heap<T, R> h(v.n);
    copy(view(h), v);
    return h;
}
template <class F, class X>
inline F to_fixed(const X& x, const char* file, int line) noexcept {
    F f;
    auto dst = view(f);
    auto src = view(x);
    check_dims(src.n, dst.n, file, line);
    copy(dst, src);
    return f;
}
template <class T, int R>
inline Heap<T, R> checked(Heap<T, R>&& h, const i64 (&want)[R], const char* file, int line) noexcept {
    check_dims(h.n, want, file, line);
    return std::move(h);
}
template <class T, int R>
inline void fill(View<T, R> v, T x) noexcept {
    if (contiguous(v)) {
        i64 n = numel(v);
        for (i64 i = 0; i < n; ++i) v.d[i] = x;
        return;
    }
    if constexpr (R == 1) {
        for (i64 i = 0; i < v.n[0]; ++i) v.d[i * v.s[0]] = x;
    } else {
        for (i64 i = 0; i < v.n[0]; ++i) {
            View<T, R - 1> a;
            a.d = v.d + i * v.s[0];
            for (int k = 1; k < R; ++k) a.n[k - 1] = v.n[k], a.s[k - 1] = v.s[k];
            fill(a, x);
        }
    }
}
template <class T, int R>
inline Heap<T, R> full(T x, const i64 (&dims)[R]) noexcept {
    Heap<T, R> h(dims);
    fill(view(h), x);
    return h;
}

/// Sum of all elements (halves accumulate in float, integers in i64).
template <class A, class T, int R>
inline A sum_all(View<T, R> v) noexcept {
    if constexpr (R == 1) {
        A acc = 0;
        if (v.s[0] == 1) {
            for (i64 i = 0; i < v.n[0]; ++i) acc += static_cast<A>(v.d[i]);
        } else {
            for (i64 i = 0; i < v.n[0]; ++i) acc += static_cast<A>(v.d[i * v.s[0]]);
        }
        return acc;
    } else {
        A acc = 0;
        for (i64 i = 0; i < v.n[0]; ++i) {
            View<T, R - 1> a;
            a.d = v.d + i * v.s[0];
            for (int k = 1; k < R; ++k) a.n[k - 1] = v.n[k], a.s[k - 1] = v.s[k];
            acc += sum_all<A>(a);
        }
        return acc;
    }
}

/// Binary tensor files: "C2T1", elem size, rank, dims, raw row-major data.
template <class X>
inline bool save(std::string_view path, const X& x) noexcept {
    auto v = view(x);
    using T = std::remove_pointer_t<decltype(v.d)>;
    constexpr int R = sizeof(v.n) / sizeof(i64);
    auto h = to_heap(v);
    char name[4096];
    std::snprintf(name, sizeof name, "%.*s", static_cast<int>(path.size()), path.data());
    std::FILE* f = std::fopen(name, "wb");
    if (!f) return false;
    const std::int32_t hdr[3] = {0x31543243, static_cast<std::int32_t>(sizeof(T)), R};
    bool ok = std::fwrite(hdr, sizeof hdr, 1, f) == 1 && std::fwrite(h.n, sizeof(i64), R, f) == static_cast<std::size_t>(R);
    ok = ok && std::fwrite(h.d, sizeof(T), static_cast<std::size_t>(h.size()), f) == static_cast<std::size_t>(h.size());
    return std::fclose(f) == 0 && ok;
}
/// Loads into an existing tensor; the file's shape must match exactly.
template <class X>
inline bool load(std::string_view path, const X& x) noexcept {
    auto v = view(x);
    using T = std::remove_pointer_t<decltype(v.d)>;
    constexpr int R = sizeof(v.n) / sizeof(i64);
    char name[4096];
    std::snprintf(name, sizeof name, "%.*s", static_cast<int>(path.size()), path.data());
    std::FILE* f = std::fopen(name, "rb");
    if (!f) return false;
    std::int32_t hdr[3];
    i64 n[R];
    bool ok = std::fread(hdr, sizeof hdr, 1, f) == 1 && hdr[0] == 0x31543243 && hdr[1] == static_cast<std::int32_t>(sizeof(T)) && hdr[2] == R;
    ok = ok && std::fread(n, sizeof(i64), R, f) == static_cast<std::size_t>(R);
    for (int k = 0; ok && k < R; ++k) ok = n[k] == v.n[k];
    if (ok) {
        Heap<T, R> h(n);
        ok = std::fread(h.d, sizeof(T), static_cast<std::size_t>(h.size()), f) == static_cast<std::size_t>(h.size());
        if (ok) copy(v, view(h));
    }
    std::fclose(f);
    return ok;
}
}  // namespace c2rt
"#;
