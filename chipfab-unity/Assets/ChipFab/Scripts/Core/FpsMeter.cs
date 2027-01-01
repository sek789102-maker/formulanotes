using UnityEngine;
using UnityEngine.UI;

namespace ChipFab
{
    /// <summary>
    /// มุมจอ: เฟรมต่อวินาที เฟรมที่ช้าสุด และเวลาของการ์ดจอ
    /// เขียนข้อความใหม่แค่วินาทีละ 2 ครั้ง เพราะการสร้างข้อความทุกเฟรมทำให้เกิดขยะในหน่วยความจำแล้วกระตุก
    /// </summary>
    [RequireComponent(typeof(Text))]
    public sealed class FpsMeter : MonoBehaviour
    {
        const float Period = .5f;

        readonly FrameTiming[] timing = new FrameTiming[1];
        Text label;
        float time, worst, gpu;
        int frames, gpuFrames;

        void Awake() => label = GetComponent<Text>();

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            time += dt;
            frames++;
            if (dt > worst) worst = dt;

            FrameTimingManager.CaptureFrameTimings();
            if (FrameTimingManager.GetLatestTimings(1, timing) > 0 && timing[0].gpuFrameTime > 0)
            {
                gpu += (float)timing[0].gpuFrameTime;
                gpuFrames++;
            }

            if (time < Period) return;
            string g = gpuFrames > 0 ? (gpu / gpuFrames).ToString("0.0") : "-";
            label.text = $"{frames / time:0} fps   max {worst * 1000f:0} ms   GPU {g} ms   {Screen.width}x{Screen.height}";
            time = worst = gpu = 0f;
            frames = gpuFrames = 0;
        }
    }
}
