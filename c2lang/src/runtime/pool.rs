//! Persistent thread pool: workers are created once, spin briefly between parallel
//! regions and then park on a condition variable. Jobs are claimed with one 64-bit CAS on
//! (generation, next index), so stale workers can never run a job of the next region.

pub const POOL: &str = r#"
namespace c2rt {
/// Worker count: $OMP_NUM_THREADS / $C2_THREADS if set, else all hardware threads.
inline std::int64_t threads() noexcept {
    static const std::int64_t n = [] {
        for (const char* var : {"C2_THREADS", "OMP_NUM_THREADS"})
            if (const char* env = std::getenv(var)) {
                long v = std::strtol(env, nullptr, 10);
                if (v > 0) return static_cast<std::int64_t>(v < 256 ? v : 256);
            }
        unsigned hw = std::thread::hardware_concurrency();
        return static_cast<std::int64_t>(hw ? (hw < 256 ? hw : 256) : 1);
    }();
    return n;
}

inline bool& in_pool() noexcept {
    thread_local bool flag = false;
    return flag;
}

class Pool {
public:
    static Pool& get() {
        static Pool pool;
        return pool;
    }
    /// Runs f(job) for job in [0, njobs); the calling thread participates. Nested calls
    /// (from inside a job) run serially.
    template <class F>
    void run(unsigned njobs, F& f) {
        if (njobs == 0) return;
        if (njobs == 1 || nworkers_ == 0 || in_pool()) {
            for (unsigned j = 0; j < njobs; ++j) f(j);
            return;
        }
        std::lock_guard<std::mutex> one_region(region_);
        job_.store(&trampoline<F>, std::memory_order_relaxed);
        ctx_.store(static_cast<void*>(&f), std::memory_order_relaxed);
        njobs_.store(njobs, std::memory_order_relaxed);
        done_.store(0, std::memory_order_relaxed);
        const std::uint64_t gen = (state_.load(std::memory_order_relaxed) >> 32) + 1;
        {
            std::lock_guard<std::mutex> lk(m_);
            state_.store(gen << 32, std::memory_order_seq_cst);
        }
        cv_.notify_all();
        in_pool() = true;
        work(gen);
        in_pool() = false;
        while (done_.load(std::memory_order_acquire) < njobs) C2_PAUSE();
    }
    ~Pool() {
        {
            std::lock_guard<std::mutex> lk(m_);
            stop_.store(true);
        }
        cv_.notify_all();
        for (unsigned i = 0; i < nworkers_; ++i) workers_[i].join();
    }

private:
    using Job = void (*)(void*, unsigned);
    template <class F>
    static void trampoline(void* ctx, unsigned j) { (*static_cast<F*>(ctx))(j); }

    Pool() {
        nworkers_ = static_cast<unsigned>(threads() - 1);
        for (unsigned i = 0; i < nworkers_; ++i) workers_[i] = std::thread([this] { worker(); });
    }
    void work(std::uint64_t gen) {
        for (;;) {
            std::uint64_t s = state_.load(std::memory_order_acquire);
            if ((s >> 32) != gen) return;
            const unsigned idx = static_cast<unsigned>(s & 0xffffffffu);
            if (idx >= njobs_.load(std::memory_order_relaxed)) return;
            if (!state_.compare_exchange_weak(s, s + 1, std::memory_order_acq_rel)) continue;
            job_.load(std::memory_order_relaxed)(ctx_.load(std::memory_order_relaxed), idx);
            done_.fetch_add(1, std::memory_order_release);
        }
    }
    void worker() {
        in_pool() = true;
        std::uint64_t seen = 0;
        for (;;) {
            auto gen = [&] { return state_.load(std::memory_order_acquire) >> 32; };
            for (int spin = 0; spin < 20000 && gen() == seen && !stop_.load(std::memory_order_relaxed); ++spin) C2_PAUSE();
            if (gen() == seen) {
                std::unique_lock<std::mutex> lk(m_);
                cv_.wait(lk, [&] { return gen() != seen || stop_.load(); });
            }
            if (stop_.load()) return;
            seen = gen();
            work(seen);
        }
    }

    std::thread workers_[256];
    unsigned nworkers_ = 0;
    std::mutex region_, m_;
    std::condition_variable cv_;
    std::atomic<bool> stop_{false};
    std::atomic<std::uint64_t> state_{0};
    std::atomic<Job> job_{nullptr};
    std::atomic<void*> ctx_{nullptr};
    std::atomic<unsigned> njobs_{0}, done_{0};
};

/// Number of chunks for a parallel loop over [lo, hi): fixed for a given thread count, so
/// reductions combined in chunk order are deterministic.
template <class I>
inline unsigned chunk_count(I lo, I hi) noexcept {
    if (!(lo < hi)) return 0;
    const auto n = static_cast<unsigned long long>(hi - lo);
    const auto t = static_cast<unsigned long long>(threads() * 4 < 256 ? threads() * 4 : 256);
    return static_cast<unsigned>(n < t ? n : t);
}
template <class T>
struct Partials {
    T slot[256];
};
/// Runs f(chunk, begin, end) over `chunks` contiguous near-equal sub-ranges of [lo, hi).
template <class I, class F>
inline void parallel_chunks(I lo, I hi, unsigned chunks, F&& f) {
    if (chunks == 0) return;
    const auto n = static_cast<unsigned long long>(hi - lo);
    const auto base = n / chunks, rem = n % chunks;
    auto job = [&](unsigned k) {
        const auto off = k * base + (k < rem ? k : rem);
        const I b = static_cast<I>(lo + static_cast<I>(off));
        const I e = static_cast<I>(b + static_cast<I>(base + (k < rem ? 1 : 0)));
        f(k, b, e);
    };
    Pool::get().run(chunks, job);
}
/// Parallel loop over [0, n) in blocks of at least `grain` iterations.
template <class F>
inline void parallel_range(std::int64_t n, std::int64_t grain, F&& f) {
    if (n <= 0) return;
    std::int64_t chunks = n / (grain > 0 ? grain : 1);
    const std::int64_t cap = threads() * 4 < 256 ? threads() * 4 : 256;
    chunks = chunks < 1 ? 1 : (chunks > cap ? cap : chunks);
    parallel_chunks<std::int64_t>(0, n, static_cast<unsigned>(chunks), [&](unsigned, std::int64_t b, std::int64_t e) { f(b, e); });
}
}  // namespace c2rt
"#;
