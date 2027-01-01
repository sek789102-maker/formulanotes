using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace ChipFab.EditorTools
{
    /// <summary>เมนู ChipFab > 3. สร้าง APK  ได้ไฟล์ Build/ChipFab3D.apk ส่งเข้ามือถือแล้วติดตั้งได้เลย</summary>
    public static class BuildApk
    {
        const string Output = "Build/ChipFab3D.apk";

        [MenuItem("ChipFab/3. สร้าง APK", priority = 3)]
        public static void Build()
        {
            string[] scenes = EditorBuildSettings.scenes.Where(s => s.enabled && File.Exists(s.path)).Select(s => s.path).ToArray();
            string problem =
                !BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android, BuildTarget.Android) ? "ยังไม่ได้ติดตั้ง Android Build Support\nเปิด Unity Hub > Installs > รูปเฟือง > Add modules" :
                scenes.Length == 0 ? "ยังไม่มีฉาก กดเมนู ChipFab > 2. สร้างฉากทดสอบ ก่อน" : null;
            if (problem != null) { Tell(problem); return; }

            Directory.CreateDirectory(Path.GetDirectoryName(Output));
            EditorUserBuildSettings.buildAppBundle = false;
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = Output,
                target = BuildTarget.Android,
                targetGroup = BuildTargetGroup.Android,
                options = BuildOptions.CompressWithLz4HC,
            });

            if (report.summary.result != BuildResult.Succeeded) { Tell("สร้าง APK ไม่สำเร็จ ดูข้อความสีแดงในหน้าต่าง Console แล้วคัดลอกส่งมาให้ผม"); return; }
            EditorUtility.RevealInFinder(Output);
            Tell($"สร้างเสร็จแล้ว {report.summary.totalSize / 1048576f:0} MB\n{Path.GetFullPath(Output)}");
        }

        static void Tell(string text)
        {
            Debug.Log("[ChipFab] " + text);
            if (!Application.isBatchMode) EditorUtility.DisplayDialog("ChipFab", text, "ตกลง");
        }
    }
}
