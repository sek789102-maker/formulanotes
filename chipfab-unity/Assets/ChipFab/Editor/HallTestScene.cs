using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UI;

namespace ChipFab.EditorTools
{
    /// <summary>
    /// เมนู ChipFab > 2. สร้างฉากทดสอบ
    /// ห้องสะอาดเปล่าขนาดเท่าโรงงานจริง 1 เฟส กล้องอยู่ระดับสายตาคนตั้งแต่เริ่ม ไม่มีภาพมุมสูง
    /// ใช้ยืนยันว่าการตั้งค่าขั้นที่ 1 ลื่นบนมือถือจริงก่อนใส่เครื่องจักร
    /// </summary>
    public static class HallTestScene
    {
        const float Bay = 12f, Height = 6f, Eye = 1.65f;
        const int BaysX = 24, BaysZ = 17, Chunk = 4; // 288 x 204 เมตร = 58,752 ตารางเมตร
        const string Root = "Assets/ChipFab", Art = Root + "/Art", ScenePath = Root + "/Scenes/HallTest.unity";

        [MenuItem("ChipFab/2. สร้างฉากทดสอบ", priority = 2)]
        public static void Build()
        {
            if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            foreach (string f in new[] { "Art", "Scenes" })
                if (!AssetDatabase.IsValidFolder(Root + "/" + f)) AssetDatabase.CreateFolder(Root, f);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            Material floor = Mat("Floor", "Universal Render Pipeline/Simple Lit", new Color(.86f, .88f, .87f), FloorTexture());
            Material white = Mat("White", "Universal Render Pipeline/Simple Lit", new Color(.90f, .92f, .92f));
            Material light = Mat("LightPanel", "Universal Render Pipeline/Unlit", new Color(1f, .99f, .96f));
            Material steel = Mat("Steel", "Universal Render Pipeline/Simple Lit", new Color(.58f, .62f, .64f));

            // แบ่งโรงงานเป็นก้อนละ 48 เมตร: ก้อนที่อยู่นอกจอไม่ถูกวาด และของในก้อนรวมเป็นชิ้นเดียว คำสั่งวาดจึงน้อย
            var hall = new GameObject("Hall").transform;
            for (int cx = 0; cx < BaysX; cx += Chunk)
                for (int cz = 0; cz < BaysZ; cz += Chunk)
                    BuildChunk(hall, cx, cz, Mathf.Min(cx + Chunk, BaysX), Mathf.Min(cz + Chunk, BaysZ), floor, white, light, steel);
            Walls(hall, white);

            CameraAndLight();
            Hud();

            var lighting = AssetDatabase.LoadAssetAtPath<LightingSettings>(Root + "/Settings/ChipFab_Lighting.lighting");
            if (lighting != null) Lightmapping.lightingSettings = lighting;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            Debug.Log("[ChipFab] สร้างฉากทดสอบแล้ว: " + ScenePath);
            if (!Application.isBatchMode) EditorUtility.DisplayDialog("ChipFab", "สร้างฉากทดสอบแล้ว\n\nกดปุ่ม Play ด้านบนเพื่อดู หรือกดเมนู ChipFab > 3. สร้าง APK", "ตกลง");
        }

        static void BuildChunk(Transform parent, int x0, int z0, int x1, int z1, Material floor, Material white, Material light, Material steel)
        {
            MeshMaker f = new(), c = new(), l = new(), p = new(), s = new();
            float ax = x0 * Bay, az = z0 * Bay, bx = x1 * Bay, bz = z1 * Bay;
            f.Up(ax, az, bx, bz, 0f, 1f / 1.2f);
            c.Down(ax, az, bx, bz, Height);
            for (int i = x0; i < x1; i++)
                for (int k = z0; k < z1; k++)
                {
                    float x = i * Bay, z = k * Bay;
                    for (int n = 0; n < 6; n++) l.Down(x + 1f + n % 2 * 6f, z + 1.4f + n / 2 * 4f, x + 5f + n % 2 * 6f, z + 2.6f + n / 2 * 4f, Height - .03f);
                    if (i > 0 && k > 0) p.Box(new Vector3(x, Height / 2f, z), new Vector3(.7f, Height, .7f));
                }
            for (int k = z0; k < z1; k++) s.Box(new Vector3((ax + bx) / 2f, 5.15f, k * Bay + 6f), new Vector3(bx - ax, .16f, .5f)); // รางขนส่งเวเฟอร์

            string id = $"{x0:00}_{z0:00}";
            f.Put(parent, "Floor " + id, floor, false);
            c.Put(parent, "Ceiling " + id, white, false);
            l.Put(parent, "Lights " + id, light, false);
            if (!p.Empty) p.Put(parent, "Columns " + id, white, true);
            s.Put(parent, "Rails " + id, steel, false);
        }

        static void Walls(Transform parent, Material white)
        {
            float w = BaysX * Bay, d = BaysZ * Bay;
            var m = new MeshMaker();
            m.Box(new Vector3(w / 2f, Height / 2f, -.1f), new Vector3(w, Height, .2f));
            m.Box(new Vector3(w / 2f, Height / 2f, d + .1f), new Vector3(w, Height, .2f));
            m.Box(new Vector3(-.1f, Height / 2f, d / 2f), new Vector3(.2f, Height, d));
            m.Box(new Vector3(w + .1f, Height / 2f, d / 2f), new Vector3(.2f, Height, d));
            m.Put(parent, "Walls", white, false);
        }

        static void CameraAndLight()
        {
            var cam = new GameObject("Player Camera", typeof(Camera), typeof(AudioListener), typeof(TurnTest)) { tag = "MainCamera" };
            cam.transform.SetPositionAndRotation(new Vector3(30f, Eye, 102f), Quaternion.Euler(0f, 90f, 0f));
            var c = cam.GetComponent<Camera>();
            c.fieldOfView = 58f;
            c.nearClipPlane = .1f;
            c.farClipPlane = 260f;
            c.allowHDR = false;
            c.backgroundColor = RenderSettings.fogColor = new Color(.84f, .88f, .90f);
            c.clearFlags = CameraClearFlags.SolidColor;
            UniversalAdditionalCameraData extra = c.GetUniversalAdditionalCameraData();
            extra.renderPostProcessing = false;
            extra.antialiasing = AntialiasingMode.None; // ใช้ MSAA จาก URP แทน ถูกกว่าบนชิปมือถือ

            // หมอกจางๆ ปลายโรงงาน: สมจริงแบบห้องสะอาดยาวมาก และช่วยซ่อนของไกลที่ลดรายละเอียด
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogStartDistance = 60f;
            RenderSettings.fogEndDistance = 250f;
            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(.72f, .75f, .77f);

            var sun = new GameObject("Main Light", typeof(Light)).GetComponent<Light>();
            sun.type = LightType.Directional;
            sun.intensity = .55f;
            sun.shadows = LightShadows.Hard;
            sun.shadowStrength = .6f;
            sun.transform.rotation = Quaternion.Euler(68f, 32f, 0f);
        }

        static void Hud()
        {
            var canvas = new GameObject("HUD", typeof(Canvas), typeof(CanvasScaler));
            canvas.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = canvas.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.matchWidthOrHeight = 1f;

            var go = new GameObject("FPS", typeof(Text), typeof(FpsMeter));
            go.transform.SetParent(canvas.transform, false);
            var t = go.GetComponent<Text>();
            t.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            t.fontSize = 34;
            t.color = new Color(.10f, .16f, .17f);
            t.raycastTarget = false; // UI ที่กดไม่ได้ต้องปิดช่องนี้ ระบบจะได้ไม่ต้องเช็กทุกครั้งที่แตะจอ
            RectTransform r = t.rectTransform;
            r.anchorMin = r.anchorMax = r.pivot = new Vector2(0f, 1f);
            r.anchoredPosition = new Vector2(90f, -40f);
            r.sizeDelta = new Vector2(1100f, 60f);
        }

        static Material Mat(string name, string shader, Color color, Texture2D map = null)
        {
            string path = $"{Art}/{name}.mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) AssetDatabase.CreateAsset(m = new Material(Shader.Find(shader)), path);
            m.SetColor("_BaseColor", color);
            if (map != null) m.SetTexture("_BaseMap", map);
            if (m.HasProperty("_SpecularHighlights")) { m.SetFloat("_SpecularHighlights", 0f); m.DisableKeyword("_SPECULAR_COLOR"); }
            EditorUtility.SetDirty(m);
            return m;
        }

        /// <summary>พื้นยกแผ่นละ 60 ซม. เจาะรูระบายอากาศ วาดด้วยโค้ด 2 x 2 แผ่นต่อภาพ</summary>
        static Texture2D FloorTexture()
        {
            const int n = 256, tile = n / 2;
            string path = Art + "/Floor.png";
            var t = new Texture2D(n, n, TextureFormat.RGB24, false);
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    int u = x % tile, v = y % tile;
                    bool seam = u < 2 || v < 2;
                    bool perforated = (x / tile + y / tile) % 2 == 0 && u > 12 && v > 12 && u < tile - 12 && v < tile - 12;
                    bool hole = perforated && (u % 8 - 4) * (u % 8 - 4) + (v % 8 - 4) * (v % 8 - 4) < 6;
                    float g = seam ? .62f : hole ? .55f : .97f;
                    t.SetPixel(x, y, new Color(g, g, g));
                }
            File.WriteAllBytes(path, t.EncodeToPNG());
            Object.DestroyImmediate(t);
            AssetDatabase.ImportAsset(path);

            var im = (TextureImporter)AssetImporter.GetAtPath(path);
            im.wrapMode = TextureWrapMode.Repeat;
            im.mipmapEnabled = true;
            im.streamingMipmaps = true;
            im.anisoLevel = 4; // พื้นมองเฉียงตลอด ไม่ใส่จะเบลอ
            im.SetPlatformTextureSettings(new TextureImporterPlatformSettings { name = "Android", overridden = true, maxTextureSize = n, format = TextureImporterFormat.ASTC_6x6 });
            im.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        /// <summary>รวมหลายชิ้นเป็นโมเดลเดียว</summary>
        sealed class MeshMaker
        {
            readonly List<Vector3> v = new(), n = new();
            readonly List<Vector2> uv = new();
            readonly List<int> t = new();

            public bool Empty => v.Count == 0;

            public void Up(float ax, float az, float bx, float bz, float y, float uvScale) =>
                Quad(new Vector3(ax, y, az), new Vector3(ax, y, bz), new Vector3(bx, y, bz), new Vector3(bx, y, az), uvScale);

            public void Down(float ax, float az, float bx, float bz, float y) =>
                Quad(new Vector3(ax, y, az), new Vector3(bx, y, az), new Vector3(bx, y, bz), new Vector3(ax, y, bz), 1f);

            public void Box(Vector3 c, Vector3 size)
            {
                Vector3 h = size / 2f;
                foreach (Vector3 d in new[] { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back })
                {
                    Vector3 a = Mathf.Abs(d.y) > .5f ? Vector3.right : Vector3.up, b = Vector3.Cross(d, a);
                    Vector3 o = c + Vector3.Scale(d, h), p = Vector3.Scale(a, h), q = Vector3.Scale(b, h);
                    Quad(o - p - q, o + p - q, o + p + q, o - p + q, 1f);
                }
            }

            // จุดเรียงตามเข็มนาฬิกาเมื่อมองจากด้านหน้า (แบบที่ Unity ใช้)
            void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, float uvScale)
            {
                int i = v.Count;
                Vector3 normal = Vector3.Cross(b - a, c - a).normalized;
                foreach (Vector3 p in new[] { a, b, c, d })
                {
                    v.Add(p);
                    n.Add(normal);
                    uv.Add(new Vector2(p.x, p.z) * uvScale);
                }
                t.AddRange(new[] { i, i + 1, i + 2, i, i + 2, i + 3 });
            }

            public void Put(Transform parent, string name, Material m, bool shadow)
            {
                var mesh = new Mesh { name = name };
                mesh.SetVertices(v);
                mesh.SetNormals(n);
                mesh.SetUVs(0, uv);
                mesh.SetTriangles(t, 0);
                mesh.RecalculateBounds();

                var go = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
                go.transform.SetParent(parent, false);
                go.GetComponent<MeshFilter>().sharedMesh = mesh;
                var r = go.GetComponent<MeshRenderer>();
                r.sharedMaterial = m;
                r.shadowCastingMode = shadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
                r.lightProbeUsage = LightProbeUsage.Off;
                r.reflectionProbeUsage = ReflectionProbeUsage.Off;
                GameObjectUtility.SetStaticEditorFlags(go, StaticEditorFlags.BatchingStatic);
            }
        }
    }
}
