using ConvoyRift.Data;
using ConvoyRift.Gameplay;
using ConvoyRift.UI;
using ConvoyRift.World;
using UnityEngine;

namespace ConvoyRift.Core
{
    /// <summary>
    /// Runtime bootstrapper placed in Assets/Scenes/ConvoyRift.unity. Pressing Play builds the full arena,
    /// lighting, camera, HUD (80 ability icons, 6 + 2 inventory / potion bar, boss and sprint timers) and the
    /// champion / mode select screen with no manual scene setup.
    /// </summary>
    public class ConvoyRiftBootstrap : MonoBehaviour
    {
        public GameMode defaultMode = GameMode.ThreeVThree;
        public string defaultChampion = "kaelen";
        public bool skipSelect = false;

        MatchManager match;
        HudManager hud;
        ShopModalUI shop;

        void Awake()
        {
            Application.targetFrameRate = 60;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            var cam = Camera.main;
            if (cam == null)
            {
                var cgo = new GameObject("Main Camera");
                cgo.tag = "MainCamera";
                cam = cgo.AddComponent<Camera>();
                cgo.AddComponent<AudioListener>();
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.05f, 0.07f, 0.1f);
            cam.transform.position = new Vector3(-60f, 40f, 60f);
            cam.transform.rotation = Quaternion.Euler(55f, 45f, 0f);

            if (FindAnyObjectByType<Light>() == null)
            {
                var lgo = new GameObject("Directional Light");
                var l = lgo.AddComponent<Light>();
                l.type = LightType.Directional;
                l.intensity = 1.15f;
                l.color = new Color(1f, 0.96f, 0.9f);
                l.shadows = LightShadows.Soft;
                lgo.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            }
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.55f, 0.62f, 0.75f);
            RenderSettings.ambientEquatorColor = new Color(0.4f, 0.42f, 0.4f);
            RenderSettings.ambientGroundColor = new Color(0.2f, 0.2f, 0.18f);

            var collision = gameObject.AddComponent<CollisionAndSpawn>();
            var builder = new GameObject("MapBuilder").AddComponent<MapBuilder>();
            match = new GameObject("MatchManager").AddComponent<MatchManager>();
            var mobs = new GameObject("MobAndBossSystem").AddComponent<MobAndBossSystem>();
            match.Builder = builder;
            match.Collision = collision;
            match.Mobs = mobs;
            match.GameCamera = cam;
            mobs.match = match;

            hud = new GameObject("HudManager").AddComponent<HudManager>();
            hud.SelectedMode = defaultMode;
            hud.SelectedChampion = defaultChampion;
            hud.Build(match);
            shop = new GameObject("ShopModalUI").AddComponent<ShopModalUI>();
            var canvas = FindAnyObjectByType<Canvas>();
            shop.Build(match, canvas != null ? canvas.transform : transform);
            hud.shop = shop;
            hud.onStartMatch = (mode, champ) =>
            {
                match.StartMatch(mode, champ);
                hud.ShowHud();
            };
            match.SetUIBlocker(screen => hud.IsPointerOverUI(screen) || shop.IsOpen || hud.SelectVisible);
            match.SetupAudio();

            if (skipSelect)
            {
                match.StartMatch(defaultMode, defaultChampion);
                hud.ShowHud();
            }
        }
    }
}
