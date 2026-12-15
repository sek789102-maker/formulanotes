//! Row-wise neural-network operators (softmax, layernorm, axis sums) over strided views,
//! parallel over rows on the pool. Halves are computed in f32.

pub const NN: &str = r#"
namespace c2rt {
template <class T> using acc_t = std::conditional_t<std::is_same_v<T, double>, double, float>;

/// Calls f(in_row, in_stride, out_row, out_stride, len) for every last-axis row, in parallel.
template <class T, class U, int R, class F>
inline void rows2(View<T, R> in, View<U, R> out, F&& f) {
    i64 nrows = 1;
    for (int k = 0; k < R - 1; ++k) nrows *= in.n[k];
    const i64 len = in.n[R - 1];
    auto row = [&](i64 r, T*& a, U*& b) {
        a = in.d;
        b = out.d;
        for (int k = R - 2; k >= 0; --k) {
            const i64 idx = r % in.n[k];
            r /= in.n[k];
            a += idx * in.s[k];
            b += idx * out.s[k];
        }
    };
    auto body = [&](i64 lo, i64 hi) {
        for (i64 r = lo; r < hi; ++r) {
            T* a;
            U* b;
            row(r, a, b);
            f(a, in.s[R - 1], b, out.s[R - 1], len);
        }
    };
    if (nrows * len >= (1 << 14) && nrows > 1) {
        parallel_range(nrows, 1, body);
    } else {
        body(0, nrows);
    }
}

template <class T, int R>
inline void softmax(View<T, R> in, View<T, R> out) {
    rows2(in, out, [](T* a, i64 sa, T* b, i64 sb, i64 n) {
        using A = acc_t<T>;
        A mx = -std::numeric_limits<A>::infinity();
        for (i64 j = 0; j < n; ++j) mx = std::max(mx, static_cast<A>(a[j * sa]));
        A total = 0;
        for (i64 j = 0; j < n; ++j) {
            A e;
            if constexpr (std::is_same_v<A, float>) e = fast_exp(static_cast<A>(a[j * sa]) - mx);
            else e = std::exp(static_cast<A>(a[j * sa]) - mx);
            b[j * sb] = static_cast<T>(e);
            total += e;
        }
        const A inv = A(1) / total;
        for (i64 j = 0; j < n; ++j) b[j * sb] = static_cast<T>(static_cast<A>(b[j * sb]) * inv);
    });
}

template <class T, int R>
inline void layernorm(View<T, R> in, View<T, 1> g, View<T, 1> be, float eps, View<T, R> out, const char* file, int line) {
    if (g.n[0] != in.n[R - 1] || be.n[0] != in.n[R - 1]) fail(file, line, "layernorm parameter size mismatch", g.n[0], in.n[R - 1]);
    rows2(in, out, [&](T* a, i64 sa, T* b, i64 sb, i64 n) {
        using A = acc_t<T>;
        A mean = 0, var = 0;
        for (i64 j = 0; j < n; ++j) mean += static_cast<A>(a[j * sa]);
        mean /= static_cast<A>(n);
        for (i64 j = 0; j < n; ++j) {
            A d = static_cast<A>(a[j * sa]) - mean;
            var += d * d;
        }
        const A rstd = A(1) / std::sqrt(var / static_cast<A>(n) + static_cast<A>(eps));
        for (i64 j = 0; j < n; ++j)
            b[j * sb] = static_cast<T>((static_cast<A>(a[j * sa]) - mean) * rstd * static_cast<A>(g.d[j * g.s[0]]) + static_cast<A>(be.d[j * be.s[0]]));
    });
}

/// Sum over one axis: result has rank R-1 and accumulator element type A.
template <class A, class T, int R>
inline Heap<A, R - 1> sum_axis(View<T, R> in, int axis) {
    i64 dims[R - 1];
    for (int k = 0, o = 0; k < R; ++k)
        if (k != axis) dims[o++] = in.n[k];
    Heap<A, R - 1> h(dims);
    const i64 total = h.size();
    for (i64 flat = 0; flat < total; ++flat) {
        i64 rem = flat;
        const T* base = in.d;
        for (int k = R - 1, o = R - 2; k >= 0; --k) {
            if (k == axis) continue;
            base += (rem % in.n[k]) * in.s[k];
            rem /= in.n[k];
            --o;
        }
        A acc = 0;
        for (i64 j = 0; j < in.n[axis]; ++j) acc += static_cast<A>(base[j * in.s[axis]]);
        h.d[flat] = acc;
    }
    return h;
}
}  // namespace c2rt
"#;
