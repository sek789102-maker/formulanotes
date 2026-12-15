//! GPU support. `GPU_EMU` runs `@kernel` grids on the CPU thread pool (blocks in
//! parallel, threads of a block in order); `GPU_CUDA` maps device buffers and launches to
//! the CUDA runtime API for `--target cuda` (`nvcc file.cu`).

pub const GPU_EMU: &str = r#"
namespace c2rt {
/// Launch coordinates of one emulated GPU thread.
struct KCtx {
    i64 block, thread, bdim, gdim;
};
template <class T>
struct Device {
    T* d = nullptr;
    i64 n = 0;
    Device() = default;
    explicit Device(i64 count) noexcept : d(static_cast<T*>(alloc_bytes(count * static_cast<i64>(sizeof(T))))), n(count) {
        std::memset(static_cast<void*>(d), 0, static_cast<std::size_t>(count) * sizeof(T));
    }
    Device(const Device&) = delete;
    Device& operator=(const Device&) = delete;
    Device(Device&& o) noexcept : d(o.d), n(o.n) { o.d = nullptr, o.n = 0; }
    Device& operator=(Device&& o) noexcept {
        if (this != &o) std::free(d), d = o.d, n = o.n, o.d = nullptr, o.n = 0;
        return *this;
    }
    ~Device() { std::free(d); }
};
template <class T, class X>
inline void to_device(Device<T>& dev, const X& x, const char* file, int line) noexcept {
    auto v = view(x);
    if (numel(v) > dev.n) fail(file, line, "tensor is larger than the device buffer", numel(v), dev.n);
    constexpr int R = sizeof(v.n) / sizeof(i64);
    View<T, R> dst;
    dst.d = dev.d;
    i64 st = 1;
    for (int k = R - 1; k >= 0; --k) dst.n[k] = v.n[k], dst.s[k] = st, st *= v.n[k];
    copy(dst, v);
}
template <class X, class T>
inline void to_host(const X& x, const Device<T>& dev, const char* file, int line) noexcept {
    auto v = view(x);
    if (numel(v) > dev.n) fail(file, line, "tensor is larger than the device buffer", numel(v), dev.n);
    constexpr int R = sizeof(v.n) / sizeof(i64);
    View<T, R> src;
    src.d = dev.d;
    i64 st = 1;
    for (int k = R - 1; k >= 0; --k) src.n[k] = v.n[k], src.s[k] = st, st *= v.n[k];
    copy(v, src);
}
template <class F>
inline void launch(i64 grid, i64 block, F&& f, const char* file, int line) {
    if (grid <= 0 || block <= 0) fail(file, line, "launch needs a positive grid and block size", grid, block);
    parallel_range(grid, 1, [&](i64 lo, i64 hi) {
        for (i64 b = lo; b < hi; ++b)
            for (i64 t = 0; t < block; ++t) f(KCtx{b, t, block, grid});
    });
}
}  // namespace c2rt
"#;

pub const GPU_CUDA: &str = r#"
#if __has_include(<cuda_runtime.h>)
#include <cuda_runtime.h>
#else
// Minimal declarations so the generated file can be syntax-checked without the CUDA SDK.
typedef int cudaError_t;
enum cudaMemcpyKind { cudaMemcpyHostToDevice = 1, cudaMemcpyDeviceToHost = 2 };
extern "C" cudaError_t cudaMalloc(void** p, std::size_t n);
extern "C" cudaError_t cudaFree(void* p);
extern "C" cudaError_t cudaMemcpy(void* d, const void* s, std::size_t n, cudaMemcpyKind k);
extern "C" cudaError_t cudaMemset(void* p, int v, std::size_t n);
extern "C" cudaError_t cudaGetLastError(void);
extern "C" cudaError_t cudaDeviceSynchronize(void);
extern "C" const char* cudaGetErrorString(cudaError_t e);
#if defined(__clang__) && defined(__CUDA__)
struct dim3 {
    unsigned x, y, z;
    __host__ __device__ dim3(unsigned a = 1, unsigned b = 1, unsigned c = 1) : x(a), y(b), z(c) {}
};
typedef struct CUstream_st* cudaStream_t;
extern "C" int cudaConfigureCall(dim3 grid, dim3 block, std::size_t shmem = 0, cudaStream_t stream = 0);
#endif
#endif
namespace c2rt {
inline void cuda_check(cudaError_t e, const char* file, int line) noexcept {
    if (e != 0) {
        std::fprintf(stderr, "%s:%d: CUDA error: %s\n", file, line, cudaGetErrorString(e));
        std::exit(102);
    }
}
template <class T>
struct Device {
    T* d = nullptr;
    i64 n = 0;
    Device() = default;
    explicit Device(i64 count) noexcept : n(count) {
        cuda_check(cudaMalloc(reinterpret_cast<void**>(&d), static_cast<std::size_t>(count) * sizeof(T)), "<runtime>", 0);
        cuda_check(cudaMemset(d, 0, static_cast<std::size_t>(count) * sizeof(T)), "<runtime>", 0);
    }
    Device(const Device&) = delete;
    Device& operator=(const Device&) = delete;
    Device(Device&& o) noexcept : d(o.d), n(o.n) { o.d = nullptr, o.n = 0; }
    Device& operator=(Device&& o) noexcept {
        if (this != &o) cudaFree(d), d = o.d, n = o.n, o.d = nullptr, o.n = 0;
        return *this;
    }
    ~Device() { if (d) cudaFree(d); }
};
template <class T, class X>
inline void to_device(Device<T>& dev, const X& x, const char* file, int line) noexcept {
    auto h = to_heap(view(x));
    if (h.size() > dev.n) fail(file, line, "tensor is larger than the device buffer", h.size(), dev.n);
    cuda_check(cudaMemcpy(dev.d, h.d, static_cast<std::size_t>(h.size()) * sizeof(T), cudaMemcpyHostToDevice), file, line);
}
template <class X, class T>
inline void to_host(const X& x, const Device<T>& dev, const char* file, int line) noexcept {
    auto v = view(x);
    auto h = to_heap(v);
    if (h.size() > dev.n) fail(file, line, "tensor is larger than the device buffer", h.size(), dev.n);
    cuda_check(cudaDeviceSynchronize(), file, line);
    cuda_check(cudaMemcpy(h.d, dev.d, static_cast<std::size_t>(h.size()) * sizeof(T), cudaMemcpyDeviceToHost), file, line);
    copy(v, view(h));
}
}  // namespace c2rt
"#;
