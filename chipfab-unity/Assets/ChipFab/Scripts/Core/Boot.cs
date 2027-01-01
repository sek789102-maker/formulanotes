using UnityEngine;

namespace ChipFab
{
    /// <summary>ทำงานครั้งเดียวก่อนฉากแรก ไม่ต้องลากใส่วัตถุใด</summary>
    public static class Boot
    {
        public const int TargetFps = 60;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Init()
        {
            // มือถือ: ถ้าไม่ตั้งค่านี้ Unity จะวิ่งแค่ราว 30 เฟรม
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = TargetFps;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            Time.fixedDeltaTime = 1f / 30f; // เกมนี้ไม่มีของกระเด็น คิดฟิสิกส์ 30 ครั้งต่อวินาทีก็พอ
            Time.maximumDeltaTime = .1f;    // เครื่องสะดุดแล้วไม่คิดฟิสิกส์ย้อนเป็นกองจนสะดุดซ้ำ
        }
    }
}
