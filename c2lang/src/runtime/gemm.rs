//! Packed, register-blocked GEMM on GCC/Clang vector extensions.
//!
//! C[M,N] = A[M,K] @ B[K,N] with any strides (views, transposes). B is packed once into
//! NR-wide panels, A is packed per job into MR-tall panels (converting f16/bf16/i8 to the
//! accumulator type), and an MR x NR micro-kernel keeps all accumulators in registers for
//! the whole K loop. Results go through a caller-supplied epilogue `epi(i, j0, row, cnt)`
//! (fused bias / activation / casts). Jobs (MC x NC output blocks) run on the pool.

pub const GEMM: &str = r#"
namespace c2rt {
typedef float vf32 __attribute__((vector_size(64), aligned(4)));
typedef double vf64 __attribute__((vector_size(64), aligned(8)));
typedef std::int32_t vi32 __attribute__((vector_size(64), aligned(4)));
template <class A> struct VecOf;
template <> struct VecOf<float> { using type = vf32; };
template <> struct VecOf<double> { using type = vf64; };
template <> struct VecOf<std::int32_t> { using type = vi32; };

template <class Acc>
struct GemmShape {
    static constexpr int L = 64 / static_cast<int>(sizeof(Acc));
    static constexpr int MR = 8;
    static constexpr int NR = 2 * L;
    static constexpr int MC = 64;
    static constexpr int NC = 8 * NR;
};

template <class Acc>
[[gnu::always_inline]] inline void micro_kernel(i64 K, const Acc* __restrict a, const Acc* __restrict b, Acc* __restrict c) noexcept {
    using V = typename VecOf<Acc>::type;
    constexpr int L = GemmShape<Acc>::L, MR = GemmShape<Acc>::MR, NR = GemmShape<Acc>::NR;
    V c0[MR], c1[MR];
#pragma GCC unroll 8
    for (int i = 0; i < MR; ++i) c0[i] = V{}, c1[i] = V{};
    for (i64 k = 0; k < K; ++k) {
        V b0, b1;
        std::memcpy(&b0, b + k * NR, sizeof(V));
        std::memcpy(&b1, b + k * NR + L, sizeof(V));
#pragma GCC unroll 8
        for (int i = 0; i < MR; ++i) {
            const V ai = V{} + a[k * MR + i];
            c0[i] += ai * b0;
            c1[i] += ai * b1;
        }
    }
#pragma GCC unroll 8
    for (int i = 0; i < MR; ++i) {
        std::memcpy(c + i * NR, &c0[i], sizeof(V));
        std::memcpy(c + i * NR + L, &c1[i], sizeof(V));
    }
}

struct Scratch {
    void* p = nullptr;
    std::size_t cap = 0;
    void* get(std::size_t bytes) noexcept {
        if (bytes > cap) {
            std::free(p);
            p = alloc_bytes(static_cast<i64>(bytes));
            cap = bytes;
        }
        return p;
    }
    ~Scratch() { std::free(p); }
};

/// Packs rows [r0, r0+rows) of A (all K columns) into MR-tall panels, zero padded.
template <class Acc, class TA>
inline void pack_a(const View<TA, 2>& A, i64 r0, i64 rows, Acc* out) noexcept {
    constexpr int MR = GemmShape<Acc>::MR;
    const i64 K = A.n[1];
    for (i64 p = 0; p < rows; p += MR) {
        Acc* dst = out + p * K;
        const i64 h = rows - p < MR ? rows - p : MR;
        for (i64 i = 0; i < MR; ++i) {
            if (i < h) {
                const TA* src = A.d + (r0 + p + i) * A.s[0];
                for (i64 k = 0; k < K; ++k) dst[k * MR + i] = static_cast<Acc>(src[k * A.s[1]]);
            } else {
                for (i64 k = 0; k < K; ++k) dst[k * MR + i] = Acc(0);
            }
        }
    }
}

/// Packs NR-wide column panel `p` of B (all K rows), zero padded.
template <class Acc, class TB>
inline void pack_b_panel(const View<TB, 2>& B, i64 p, Acc* out) noexcept {
    constexpr int NR = GemmShape<Acc>::NR;
    const i64 K = B.n[0], N = B.n[1], c0 = p * NR;
    const i64 w = N - c0 < NR ? N - c0 : NR;
    for (i64 k = 0; k < K; ++k) {
        const TB* src = B.d + k * B.s[0] + c0 * B.s[1];
        Acc* dst = out + k * NR;
        if (B.s[1] == 1) {
            for (i64 j = 0; j < w; ++j) dst[j] = static_cast<Acc>(src[j]);
        } else {
            for (i64 j = 0; j < w; ++j) dst[j] = static_cast<Acc>(src[j * B.s[1]]);
        }
        for (i64 j = w; j < NR; ++j) dst[j] = Acc(0);
    }
}

template <class Acc, class TA, class TB, class Epi>
inline void gemm(View<TA, 2> A, View<TB, 2> B, Epi&& epi, const char* file, int line) {
    using S = GemmShape<Acc>;
    constexpr int MR = S::MR, NR = S::NR;
    const i64 M = A.n[0], K = A.n[1], N = B.n[1];
    if (B.n[0] != K) fail(file, line, "matmul inner dimensions differ", K, B.n[0]);
    if (M == 0 || N == 0) return;
    const i64 panels = (N + NR - 1) / NR;
    Acc* bp = static_cast<Acc*>(alloc_bytes(panels * K * NR * static_cast<i64>(sizeof(Acc))));
    const bool big = M * N * K >= (1 << 15);
    auto pack_job = [&](unsigned p) { pack_b_panel<Acc>(B, static_cast<i64>(p), bp + static_cast<i64>(p) * K * NR); };
    if (big) {
        Pool::get().run(static_cast<unsigned>(panels), pack_job);
    } else {
        for (i64 p = 0; p < panels; ++p) pack_job(static_cast<unsigned>(p));
    }
    // Block sizes shrink for small problems so every worker gets a share.
    i64 MC = S::MC, NC = S::NC;
    const i64 want = 2 * threads();
    auto jobs_for = [&](i64 mc, i64 nc) { return ((M + mc - 1) / mc) * ((N + nc - 1) / nc); };
    while (big && jobs_for(MC, NC) < want && NC > NR) NC /= 2;
    while (big && jobs_for(MC, NC) < want && MC > MR) MC /= 2;
    const i64 mblocks = (M + MC - 1) / MC, nblocks = (N + NC - 1) / NC;
    auto job = [&](unsigned jid) {
        thread_local Scratch scratch;
        const i64 mb = static_cast<i64>(jid) / nblocks, nb = static_cast<i64>(jid) % nblocks;
        const i64 r0 = mb * MC, rows = M - r0 < MC ? M - r0 : MC;
        const i64 rows_pad = (rows + MR - 1) / MR * MR;
        Acc* ap = static_cast<Acc*>(scratch.get(static_cast<std::size_t>(rows_pad * K + 1) * sizeof(Acc)));
        pack_a<Acc>(A, r0, rows, ap);
        alignas(64) Acc c[MR * NR];
        const i64 p_end = ((nb + 1) * NC < N ? (nb + 1) * NC : N);
        for (i64 c0 = nb * NC; c0 < p_end; c0 += NR) {
            const Acc* bpan = bp + (c0 / NR) * K * NR;
            const i64 w = N - c0 < NR ? N - c0 : NR;
            for (i64 p = 0; p < rows; p += MR) {
                micro_kernel<Acc>(K, ap + p * K, bpan, c);
                const i64 h = rows - p < MR ? rows - p : MR;
                for (i64 i = 0; i < h; ++i) epi(r0 + p + i, c0, c + i * NR, w);
            }
        }
    };
    const i64 jobs = mblocks * nblocks;
    if (big && jobs > 1) {
        Pool::get().run(static_cast<unsigned>(jobs), job);
    } else {
        for (i64 j = 0; j < jobs; ++j) job(static_cast<unsigned>(j));
    }
    std::free(bp);
}
}  // namespace c2rt
"#;
