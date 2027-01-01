using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace ChipFab.EditorTools
{
    /// <summary>
    /// เมนู ChipFab > 1. ตั้งค่าโปรเจกต์ให้ลื่น
    /// ตั้งค่าที่ปกติต้องกดเองราว 40 จุด กดซ้ำได้ ไม่เสียหาย
    /// </summary>
    public static class ProjectSetup
    {
        const string Folder = "Assets/ChipFab/Settings";
        const string AppId = "com.sek789102.chipfab3d";

        static readonly List<string> problems = new();

        [MenuItem("ChipFab/1. ตั้งค่าโปรเจกต์ให้ลื่น", priority = 1)]
        public static void Run()
        {
            problems.Clear();
            if (!AssetDatabase.IsValidFolder(Folder)) AssetDatabase.CreateFolder("Assets/ChipFab", "Settings");

            Player();
            UniversalRenderPipelineAsset urp = Pipeline();
            if (urp != null) Quality(urp);
            Lighting();
            AssetDatabase.SaveAssets();

            string text = problems.Count == 0
                ? "ตั้งค่าครบแล้ว\n\nต่อไปกดเมนู ChipFab > 2. สร้างฉากทดสอบ"
                : "ตั้งค่าแล้ว แต่มีบางจุดที่ต้องดู:\n\n- " + string.Join("\n- ", problems);
            Debug.Log("[ChipFab] " + text);
            if (!Application.isBatchMode) EditorUtility.DisplayDialog("ChipFab", text, "ตกลง");
        }

        // ---------- ตัวเกมและการคอมไพล์ ----------
        static void Player()
        {
            NamedBuildTarget android = NamedBuildTarget.Android;
            PlayerSettings.productName = "ChipFab 3D";
            PlayerSettings.SetApplicationIdentifier(android, AppId);

            // แนวนอนเท่านั้น
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;

            // โค้ด C# ถูกแปลงเป็นภาษาเครื่อง (IL2CPP) เร็วกว่า Mono
            PlayerSettings.SetScriptingBackend(android, ScriptingImplementation.IL2CPP);
            PlayerSettings.SetIl2CppCodeGeneration(android, Il2CppCodeGeneration.OptimizeSpeed);
            PlayerSettings.SetManagedStrippingLevel(android, ManagedStrippingLevel.Medium);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.gcIncremental = true; // เก็บขยะทีละนิด ไม่หยุดเกมทั้งเฟรม

            // Vulkan ก่อน ถ้าเครื่องไม่รองรับค่อยใช้ OpenGL ES 3
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.Vulkan, GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.SetMobileMTRendering(android, true);      // สั่งวาดบนอีกคอร์
            PlayerSettings.Android.optimizedFramePacing = true;      // ส่งเฟรมเป็นจังหวะเท่ากัน ลดอาการกระตุก
            PlayerSettings.enableFrameTimingStats = true;            // ให้ตัววัดอ่านเวลาการ์ดจอได้
            PlayerSettings.accelerometerFrequency = 0;               // ไม่ใช้เซนเซอร์เอียง

            EditorUserBuildSettings.androidBuildSubtarget = MobileTextureSubtarget.ASTC;
        }

        // ---------- ตัววาดภาพ (URP) ----------
        static UniversalRenderPipelineAsset Pipeline()
        {
            const string path = Folder + "/ChipFab_URP.asset", rendererPath = Folder + "/ChipFab_Renderer.asset";
            var urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
            if (urp == null)
            {
                // คัดลอกชุดสำหรับมือถือที่มากับแม่แบบ 3D URP จะได้ตรงกับรุ่น Unity ที่ใช้เสมอ
                string source = AssetDatabase.FindAssets("t:UniversalRenderPipelineAsset").Select(AssetDatabase.GUIDToAssetPath)
                    .OrderByDescending(p => p.Contains("Mobile")).FirstOrDefault();
                if (source == null)
                {
                    problems.Add("ไม่พบ URP: ตอนสร้างโปรเจกต์ต้องเลือกแม่แบบ 3D URP");
                    return null;
                }
                var original = new SerializedObject(AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(source));
                Object renderer = original.FindProperty("m_RendererDataList").GetArrayElementAtIndex(0).objectReferenceValue;
                AssetDatabase.CopyAsset(source, path);
                AssetDatabase.CopyAsset(AssetDatabase.GetAssetPath(renderer), rendererPath);
                urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
            }
            var data = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rendererPath);

            var u = new SerializedObject(urp);
            u.FindProperty("m_RendererDataList").arraySize = 1;
            u.FindProperty("m_RendererDataList").GetArrayElementAtIndex(0).objectReferenceValue = data;
            Set(u, "m_DefaultRendererIndex", 0);

            // ของที่กินแรงแล้วแทบไม่เห็นผลบนจอมือถือ: ปิด
            Set(u, "m_RequireDepthTexture", false);
            Set(u, "m_RequireOpaqueTexture", false);
            Set(u, "m_SupportsHDR", false);

            // ความละเอียด: วาด 80% แล้วขยาย ตัวหนังสือบน UI ยังคมเต็ม
            Set(u, "m_RenderScale", .8f);
            Set(u, "m_MSAA", 2);

            // แสงและเงา: เงาสดแค่จากไฟหลักในระยะใกล้ ที่เหลือใช้แสงที่อบไว้ล่วงหน้า
            Set(u, "m_MainLightShadowsSupported", true);
            Set(u, "m_MainLightShadowmapResolution", 1024);
            Set(u, "m_ShadowDistance", 20f);
            Set(u, "m_ShadowCascadeCount", 1);
            Set(u, "m_SoftShadowsSupported", false);
            Set(u, "m_AdditionalLightsRenderingMode", 0);
            Set(u, "m_AdditionalLightShadowsSupported", false);
            Set(u, "m_ReflectionProbeBlending", false);
            Set(u, "m_ReflectionProbeBoxProjection", false);
            Set(u, "m_SupportsLightCookies", false);
            Set(u, "m_SupportsLightLayers", false);
            Set(u, "m_MixedLightingSupported", true);

            // ลดคำสั่งวาดฝั่ง CPU  GPU Resident Drawer ปิดไว้ก่อน เพราะต้องใช้ Forward+ จะตัดสินด้วยการวัดในขั้นที่ 4
            Set(u, "m_UseSRPBatcher", true);
            Set(u, "m_SupportsDynamicBatching", false);
            Set(u, "m_GPUResidentDrawerMode", 0);
            u.ApplyModifiedPropertiesWithoutUndo();

            if (data != null)
            {
                data.renderingMode = RenderingMode.Forward;
                data.depthPrimingMode = DepthPrimingMode.Disabled; // ชิปมือถือคัดของที่โดนบังเองอยู่แล้ว
                foreach (ScriptableRendererFeature f in data.rendererFeatures) if (f != null) f.SetActive(false); // เช่น SSAO
                EditorUtility.SetDirty(data);
            }
            else problems.Add("ไม่พบไฟล์ Renderer ของ URP");

            EditorUtility.SetDirty(urp);
            GraphicsSettings.defaultRenderPipeline = urp;
            return urp;
        }

        // ---------- คุณภาพ ----------
        static void Quality(RenderPipelineAsset urp)
        {
            int current = QualitySettings.GetQualityLevel();
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = urp;
                QualitySettings.vSyncCount = 0;
                QualitySettings.anisotropicFiltering = AnisotropicFiltering.Enable; // เปิดเฉพาะภาพผิวที่ขอ เช่น พื้น
                QualitySettings.skinWeights = SkinWeights.TwoBones;
                QualitySettings.realtimeReflectionProbes = false;
                QualitySettings.lodBias = 1f;
                QualitySettings.streamingMipmapsActive = true;       // โหลดภาพผิวเท่าที่มองเห็น โรงงานใหญ่แต่แรมไม่บวม
                QualitySettings.streamingMipmapsMemoryBudget = 256f;
                QualitySettings.asyncUploadTimeSlice = 2;            // ทยอยโหลด ไม่แย่งเวลาเฟรม
            }
            QualitySettings.SetQualityLevel(current, false);
        }

        // ---------- แสงที่อบไว้ล่วงหน้า ----------
        static void Lighting()
        {
            const string path = Folder + "/ChipFab_Lighting.lighting";
            var l = AssetDatabase.LoadAssetAtPath<LightingSettings>(path);
            if (l == null) AssetDatabase.CreateAsset(l = new LightingSettings(), path);
            l.bakedGI = true;
#pragma warning disable 618 // Unity 6.7 กำลังเลิกใช้ระบบนี้ ปิดไว้ให้แน่ใจ
            l.realtimeGI = false;
#pragma warning restore 618
            l.mixedBakeMode = MixedLightingMode.Subtractive;
            l.directionalityMode = LightmapsMode.NonDirectional; // ครึ่งหนึ่งของหน่วยความจำแบบ Directional
            l.lightmapResolution = 6f;                           // จุดแสงต่อเมตร โรงงาน 290 x 200 เมตรใช้มากกว่านี้ไม่ไหว
            l.lightmapMaxSize = 1024;
            l.lightmapPadding = 2;
            EditorUtility.SetDirty(l);
        }

        /// <summary>ตั้งค่าตามชื่อช่อง ถ้า Unity รุ่นใหม่เปลี่ยนชื่อจะรายงาน ไม่ทำให้ทั้งชุดล้ม</summary>
        static void Set(SerializedObject o, string name, object value)
        {
            SerializedProperty p = o.FindProperty(name);
            if (p == null) { problems.Add("Unity รุ่นนี้ไม่มีช่อง " + name); return; }
            switch (value)
            {
                case bool b: p.boolValue = b; break;
                case float f: p.floatValue = f; break;
                case int i: p.intValue = i; break;
            }
        }
    }
}
