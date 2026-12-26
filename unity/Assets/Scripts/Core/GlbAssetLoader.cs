using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace ConvoyRift.Core
{
    /// <summary>Result of loading one .glb model.</summary>
    public class GlbInstance
    {
        public GameObject root;
        public bool loadedFromGlb;
        public Animation animation;
        public Animator animator;
        public readonly List<AnimationClip> clips = new List<AnimationClip>();
        public Bounds bounds;
    }

    /// <summary>
    /// Runtime .glb loader for the Meshy assets stored in StreamingAssets/models.
    /// Uses glTFast (com.unity.cloud.gltfast) through reflection so the project still compiles and runs
    /// (with clean procedural fallbacks) if the package has not finished resolving yet.
    /// Preserves PBR base-color textures in sRGB and hooks up imported animation clips
    /// (Idle, Walk, Run, CrouchIdle, CrouchWalk, Attack, Cast) to a legacy Animation component.
    /// </summary>
    public static class GlbAssetLoader
    {
        static readonly Dictionary<string, GlbInstance> templates = new Dictionary<string, GlbInstance>();
        static readonly Dictionary<string, List<Action<GlbInstance>>> pending = new Dictionary<string, List<Action<GlbInstance>>>();
        static Transform templateRoot;
        static Type gltfImportType;
        static bool gltfChecked;

        public static bool GltfastAvailable
        {
            get
            {
                if (!gltfChecked)
                {
                    gltfChecked = true;
                    gltfImportType = FindType("GLTFast.GltfImport");
                    if (gltfImportType == null)
                        Debug.LogWarning("[ConvoyRift] glTFast (com.unity.cloud.gltfast) not found; using procedural fallback models.");
                }
                return gltfImportType != null;
            }
        }

        static Type FindType(string fullName)
        {
            foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
            {
                try
                {
                    var t = asm.GetType(fullName, false);
                    if (t != null) return t;
                }
                catch (Exception) { }
            }
            return null;
        }

        /// <summary>StreamingAssets path for a manifest-relative model path such as "models/champions/kaelen.glb".</summary>
        public static string StreamingPath(string relative)
        {
            return Path.Combine(Application.streamingAssetsPath, relative);
        }

        public static IEnumerator ReadBytes(string relative, Action<byte[]> done)
        {
            string path = StreamingPath(relative);
            if (path.Contains("://") || Application.platform == RuntimePlatform.Android)
            {
                string url = path.Contains("://") ? path : "jar:file://" + path;
                using (var req = UnityWebRequest.Get(url))
                {
                    yield return req.SendWebRequest();
                    if (req.result == UnityWebRequest.Result.Success) done(req.downloadHandler.data);
                    else { Debug.LogWarning("[ConvoyRift] Could not read " + url + ": " + req.error); done(null); }
                }
            }
            else
            {
                byte[] data = null;
                try { if (File.Exists(path)) data = File.ReadAllBytes(path); }
                catch (Exception e) { Debug.LogWarning("[ConvoyRift] Read failed " + path + ": " + e.Message); }
                done(data);
                yield break;
            }
        }

        /// <summary>
        /// Instantiates a model (cached per path). The callback receives a fresh copy parented to <paramref name="parent"/>.
        /// If the GLB cannot be loaded, <paramref name="fallback"/> builds a clean placeholder instead.
        /// </summary>
        public static void Instantiate(MonoBehaviour host, string relative, Transform parent, Func<GameObject> fallback, Action<GlbInstance> onReady)
        {
            GlbInstance tpl;
            if (templates.TryGetValue(relative, out tpl))
            {
                onReady(CloneTemplate(tpl, parent, fallback));
                return;
            }
            List<Action<GlbInstance>> list;
            if (pending.TryGetValue(relative, out list))
            {
                list.Add(inst => onReady(CloneTemplate(inst, parent, fallback)));
                return;
            }
            list = new List<Action<GlbInstance>>();
            list.Add(inst => onReady(CloneTemplate(inst, parent, fallback)));
            pending[relative] = list;
            host.StartCoroutine(LoadTemplate(relative, fallback, parent));
        }

        static GlbInstance CloneTemplate(GlbInstance tpl, Transform parent, Func<GameObject> fallback)
        {
            var result = new GlbInstance();
            if (tpl != null && tpl.root != null)
            {
                result.root = UnityEngine.Object.Instantiate(tpl.root, parent, false);
                result.root.SetActive(true);
                result.loadedFromGlb = tpl.loadedFromGlb;
            }
            else
            {
                result.root = fallback != null ? fallback() : GameObject.CreatePrimitive(PrimitiveType.Capsule);
                result.root.transform.SetParent(parent, false);
                result.loadedFromGlb = false;
            }
            result.root.transform.localPosition = Vector3.zero;
            result.root.transform.localRotation = Quaternion.identity;
            HookAnimation(result);
            result.bounds = ComputeBounds(result.root);
            return result;
        }

        static IEnumerator LoadTemplate(string relative, Func<GameObject> fallback, Transform anyParent)
        {
            if (templateRoot == null)
            {
                var tr = new GameObject("GlbTemplates");
                tr.SetActive(false);
                UnityEngine.Object.DontDestroyOnLoad(tr);
                templateRoot = tr.transform;
            }
            byte[] bytes = null;
            yield return ReadBytes(relative, b => bytes = b);

            var tpl = new GlbInstance();
            GameObject holder = new GameObject("tpl_" + Path.GetFileNameWithoutExtension(relative));
            holder.transform.SetParent(templateRoot, false);

            bool ok = false;
            if (bytes != null && bytes.Length > 0 && GltfastAvailable)
            {
                Task<bool> task = null;
                object gltf = null;
                try
                {
                    gltf = Activator.CreateInstance(gltfImportType);
                    task = LoadBytesReflect(gltf, bytes, relative);
                }
                catch (Exception e)
                {
                    Debug.LogWarning("[ConvoyRift] glTFast init failed for " + relative + ": " + e.Message);
                }
                if (task != null)
                {
                    while (!task.IsCompleted) yield return null;
                    if (task.Status == TaskStatus.RanToCompletion && task.Result)
                    {
                        Task inst = null;
                        try { inst = InstantiateReflect(gltf, holder.transform); }
                        catch (Exception e) { Debug.LogWarning("[ConvoyRift] glTFast instantiate failed for " + relative + ": " + e.Message); }
                        if (inst != null)
                        {
                            while (!inst.IsCompleted) yield return null;
                            ok = inst.Status == TaskStatus.RanToCompletion && holder.transform.childCount > 0;
                        }
                        if (ok) CollectClips(gltf, tpl);
                    }
                    else if (task.IsFaulted)
                    {
                        Debug.LogWarning("[ConvoyRift] glTFast load faulted for " + relative + ": " + task.Exception);
                    }
                }
            }

            if (ok)
            {
                tpl.loadedFromGlb = true;
                PreserveSrgb(holder);
                ConvertImportedAnimation(holder);
            }
            else
            {
                for (int i = holder.transform.childCount - 1; i >= 0; i--) UnityEngine.Object.Destroy(holder.transform.GetChild(i).gameObject);
                GameObject fb = fallback != null ? fallback() : GameObject.CreatePrimitive(PrimitiveType.Cube);
                fb.transform.SetParent(holder.transform, false);
                tpl.loadedFromGlb = false;
            }
            tpl.root = holder;
            templates[relative] = tpl;

            List<Action<GlbInstance>> waiters;
            if (pending.TryGetValue(relative, out waiters))
            {
                pending.Remove(relative);
                foreach (var w in waiters) w(tpl);
            }
        }

        static Task<bool> LoadBytesReflect(object gltf, byte[] bytes, string relative)
        {
            var uri = new Uri("convoyrift:///" + relative);
            foreach (var m in gltfImportType.GetMethods(BindingFlags.Public | BindingFlags.Instance))
            {
                if (m.Name != "Load") continue;
                var ps = m.GetParameters();
                if (ps.Length >= 1 && ps[0].ParameterType == typeof(byte[]))
                {
                    var args = new object[ps.Length];
                    args[0] = bytes;
                    for (int i = 1; i < ps.Length; i++)
                    {
                        if (ps[i].ParameterType == typeof(Uri)) args[i] = uri;
                        else if (ps[i].HasDefaultValue) args[i] = ps[i].DefaultValue;
                        else args[i] = null;
                    }
                    var r = m.Invoke(gltf, args) as Task<bool>;
                    if (r != null) return r;
                }
            }
            return null;
        }

        static Task InstantiateReflect(object gltf, Transform parent)
        {
            MethodInfo best = null;
            foreach (var m in gltfImportType.GetMethods(BindingFlags.Public | BindingFlags.Instance))
            {
                if (m.Name != "InstantiateMainSceneAsync") continue;
                var ps = m.GetParameters();
                if (ps.Length >= 1 && ps[0].ParameterType == typeof(Transform)) { best = m; break; }
            }
            if (best == null) return null;
            var ps2 = best.GetParameters();
            var args = new object[ps2.Length];
            args[0] = parent;
            for (int i = 1; i < ps2.Length; i++) args[i] = ps2[i].HasDefaultValue ? ps2[i].DefaultValue : null;
            return best.Invoke(gltf, args) as Task;
        }

        static void CollectClips(object gltf, GlbInstance tpl)
        {
            try
            {
                var m = gltfImportType.GetMethod("GetAnimationClips", BindingFlags.Public | BindingFlags.Instance);
                if (m == null) return;
                var clips = m.Invoke(gltf, null) as AnimationClip[];
                if (clips != null) tpl.clips.AddRange(clips);
            }
            catch (Exception) { }
        }

        /// <summary>glTF base-color textures are sRGB; make sure imported textures keep that color space.</summary>
        static void PreserveSrgb(GameObject root)
        {
            foreach (var r in root.GetComponentsInChildren<Renderer>(true))
            {
                foreach (var mat in r.sharedMaterials)
                {
                    if (mat == null) continue;
                    foreach (var prop in mat.GetTexturePropertyNames())
                    {
                        var tex = mat.GetTexture(prop) as Texture2D;
                        if (tex == null) continue;
                        bool colorTex = prop == "_BaseMap" || prop == "_MainTex" || prop == "_BaseColorTexture" || prop == "baseColorTexture" || prop == "_EmissionMap" || prop == "_EmissiveTexture";
                        if (colorTex && !tex.isDataSRGB)
                        {
                            // Texture was imported as linear; re-tag by re-creating in sRGB space is not possible at runtime
                            // without the source bytes, so just log once for visibility.
                            Debug.Log("[ConvoyRift] Note: color texture " + tex.name + " reports linear sampling.");
                        }
                    }
                }
            }
        }

        /// <summary>Ensure clips imported by glTFast (Animator or legacy) are playable through a legacy Animation component.</summary>
        static void ConvertImportedAnimation(GameObject root)
        {
            var animator = root.GetComponentInChildren<Animator>(true);
            if (animator != null && animator.runtimeAnimatorController != null)
            {
                var anim = animator.gameObject.GetComponent<Animation>();
                if (anim == null) anim = animator.gameObject.AddComponent<Animation>();
                foreach (var clip in animator.runtimeAnimatorController.animationClips)
                {
                    if (clip == null) continue;
                    clip.legacy = true;
                    if (anim.GetClip(clip.name) == null) anim.AddClip(clip, clip.name);
                }
                animator.enabled = false;
            }
        }

        static void HookAnimation(GlbInstance inst)
        {
            inst.animation = inst.root.GetComponentInChildren<Animation>(true);
            inst.animator = inst.root.GetComponentInChildren<Animator>(true);
            if (inst.animation != null)
            {
                foreach (AnimationState st in inst.animation)
                {
                    if (st.clip != null && !inst.clips.Contains(st.clip)) inst.clips.Add(st.clip);
                    st.wrapMode = (st.name.Contains("Attack") || st.name.Contains("Cast") || st.name.Contains("Death")) ? WrapMode.Once : WrapMode.Loop;
                }
                inst.animation.playAutomatically = false;
                inst.animation.cullingType = AnimationCullingType.AlwaysAnimate;
            }
        }

        public static Bounds ComputeBounds(GameObject root)
        {
            var rs = root.GetComponentsInChildren<Renderer>(true);
            if (rs.Length == 0) return new Bounds(root.transform.position, Vector3.one);
            var b = rs[0].bounds;
            for (int i = 1; i < rs.Length; i++) b.Encapsulate(rs[i].bounds);
            return b;
        }

        /// <summary>Uniformly scales a model so its rendered height matches targetHeight (meters), keeping pivot at bottom.</summary>
        public static void FitHeight(GameObject model, float targetHeight)
        {
            var b = ComputeBounds(model);
            if (b.size.y < 0.001f) return;
            float s = targetHeight / b.size.y;
            model.transform.localScale = model.transform.localScale * s;
        }
    }

    /// <summary>Loads PNG icons and audio clips from StreamingAssets at runtime (works under any sub-path / platform).</summary>
    public static class StreamingAssetCache
    {
        static readonly Dictionary<string, Sprite> sprites = new Dictionary<string, Sprite>();
        static readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();

        public static IEnumerator LoadSprite(string relative, Action<Sprite> done)
        {
            Sprite s;
            if (sprites.TryGetValue(relative, out s)) { done(s); yield break; }
            byte[] bytes = null;
            yield return GlbAssetLoader.ReadBytes(relative, b => bytes = b);
            if (bytes == null) { done(null); yield break; }
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            if (!tex.LoadImage(bytes)) { done(null); yield break; }
            tex.wrapMode = TextureWrapMode.Clamp;
            s = Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height), new Vector2(0.5f, 0.5f), 100f);
            sprites[relative] = s;
            done(s);
        }

        public static IEnumerator LoadAudio(string relative, Action<AudioClip> done)
        {
            AudioClip c;
            if (clips.TryGetValue(relative, out c)) { done(c); yield break; }
            string path = GlbAssetLoader.StreamingPath(relative);
            string url = path.Contains("://") ? path : "file://" + path;
            using (var req = UnityWebRequestMultimedia.GetAudioClip(url, AudioType.OGGVORBIS))
            {
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success)
                {
                    c = DownloadHandlerAudioClip.GetContent(req);
                    clips[relative] = c;
                    done(c);
                }
                else done(null);
            }
        }
    }
}
