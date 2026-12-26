using System.Collections.Generic;
using ConvoyRift.Core;
using ConvoyRift.Data;
using ConvoyRift.Gameplay;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ConvoyRift.UI
{
    /// <summary>
    /// Runtime HUD: illustrated ability icons (Passive, Q, W, E, R + Attack / Recall / Shop / potions) loaded from
    /// StreamingAssets/icons/abilities, 6 item slots + 2 smaller potion slots, HP/Mana/XP bars, level, gold, KDA,
    /// match clock, opening sprint timer, next wave and 90s jungle boss timers, minimap-less score, announcement banner.
    /// Responsive: bottom bar wraps into two rows on narrow portrait screens.
    /// </summary>
    public class HudManager : MonoBehaviour
    {
        public MatchManager match;
        public ShopModalUI shop;
        public System.Action onReturnToSelect;

        Canvas canvas;
        RectTransform root;
        Font font;
        GameObject hudRoot, selectRoot, endRoot;
        Text clock, announce, sprintText, waveText, bossText, levelText, goldText, kdaText, statsText, endText;
        Image hpFill, manaFill, xpFill;
        Text hpText, manaText;
        readonly List<AbilityButton> abilityButtons = new List<AbilityButton>();
        readonly List<Image> itemIcons = new List<Image>();
        readonly List<Text> itemLabels = new List<Text>();
        readonly Image[] potionIcons = new Image[2];
        readonly Text[] potionCounts = new Text[2];
        RectTransform bottomBar;
        string loadedChampion;
        readonly Dictionary<string, Sprite> iconCache = new Dictionary<string, Sprite>();

        public GameMode SelectedMode = GameMode.ThreeVThree;
        public string SelectedChampion = "kaelen";
        public System.Action<GameMode, string> onStartMatch;

        class AbilityButton
        {
            public RectTransform rect;
            public Image icon;
            public Image cooldown;
            public Text cooldownText;
            public Text badge;
            public int index; // -1 passive, 0..3 QWER, 10 attack, 11 recall, 12 shop
        }

        static Font BuiltinFont()
        {
            Font f = null;
            try { f = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch (System.Exception) { }
            if (f == null) { try { f = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch (System.Exception) { } }
            return f;
        }

        public void Build(MatchManager m)
        {
            match = m;
            font = BuiltinFont();
            EnsureEventSystem();
            var cgo = new GameObject("ConvoyRiftCanvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            cgo.transform.SetParent(transform, false);
            canvas = cgo.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = cgo.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280f, 720f);
            scaler.matchWidthOrHeight = 0.5f;
            root = cgo.GetComponent<RectTransform>();

            BuildHud();
            BuildSelect();
            BuildEnd();
            ShowSelect();
        }

        static void EnsureEventSystem()
        {
            if (FindAnyObjectByType<EventSystem>() != null) return;
            var es = new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));
        }

        // ------------------------------------------------------------------
        // UI helpers
        // ------------------------------------------------------------------
        RectTransform Panel(Transform parent, string name, Vector2 anchorMin, Vector2 anchorMax, Vector2 offsetMin, Vector2 offsetMax, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin; rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin; rt.offsetMax = offsetMax;
            go.GetComponent<Image>().color = color;
            return rt;
        }

        Text Label(Transform parent, string name, string text, int size, TextAnchor anchor, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Text));
            go.transform.SetParent(parent, false);
            var t = go.GetComponent<Text>();
            t.font = font;
            t.text = text;
            t.fontSize = size;
            t.alignment = anchor;
            t.color = color;
            t.horizontalOverflow = HorizontalWrapMode.Overflow;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            t.raycastTarget = false;
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            return t;
        }

        Button MakeButton(Transform parent, string name, string text, Vector2 size, Color color, UnityEngine.Events.UnityAction onClick)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            go.GetComponent<RectTransform>().sizeDelta = size;
            go.GetComponent<Image>().color = color;
            var b = go.GetComponent<Button>();
            if (onClick != null) b.onClick.AddListener(onClick);
            Label(go.transform, "Label", text, 18, TextAnchor.MiddleCenter, Color.white);
            return b;
        }

        Image Bar(Transform parent, string name, Vector2 anchorMin, Vector2 anchorMax, Vector2 offMin, Vector2 offMax, Color back, Color fill, out Text label)
        {
            var bg = Panel(parent, name, anchorMin, anchorMax, offMin, offMax, back);
            var f = new GameObject("Fill", typeof(RectTransform), typeof(Image));
            f.transform.SetParent(bg, false);
            var frt = f.GetComponent<RectTransform>();
            frt.anchorMin = Vector2.zero; frt.anchorMax = Vector2.one;
            frt.offsetMin = new Vector2(2f, 2f); frt.offsetMax = new Vector2(-2f, -2f);
            var img = f.GetComponent<Image>();
            img.color = fill;
            img.type = Image.Type.Filled;
            img.fillMethod = Image.FillMethod.Horizontal;
            img.fillAmount = 1f;
            img.raycastTarget = false;
            label = Label(bg, "Text", "", 14, TextAnchor.MiddleCenter, Color.white);
            return img;
        }

        void LoadIcon(string relative, Image target)
        {
            Sprite s;
            if (iconCache.TryGetValue(relative, out s)) { if (target != null) { target.sprite = s; target.color = Color.white; } return; }
            StartCoroutine(StreamingAssetCache.LoadSprite(relative, sprite =>
            {
                if (sprite == null || target == null) return;
                iconCache[relative] = sprite;
                target.sprite = sprite;
                target.color = Color.white;
            }));
        }

        // ------------------------------------------------------------------
        void BuildHud()
        {
            hudRoot = new GameObject("HUD", typeof(RectTransform));
            hudRoot.transform.SetParent(root, false);
            var hrt = hudRoot.GetComponent<RectTransform>();
            hrt.anchorMin = Vector2.zero; hrt.anchorMax = Vector2.one; hrt.offsetMin = Vector2.zero; hrt.offsetMax = Vector2.zero;

            // Top bar
            var top = Panel(hrt, "TopBar", new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(-260f, -64f), new Vector2(260f, -6f), new Color(0.03f, 0.05f, 0.09f, 0.75f));
            clock = Label(top, "Clock", "00:00", 24, TextAnchor.UpperCenter, Color.white);
            var timers = Panel(top, "Timers", new Vector2(0f, 0f), new Vector2(1f, 0.5f), Vector2.zero, Vector2.zero, new Color(0f, 0f, 0f, 0f));
            waveText = Label(timers, "Wave", "", 14, TextAnchor.MiddleLeft, new Color(0.8f, 0.9f, 1f));
            bossText = Label(timers, "Boss", "", 14, TextAnchor.MiddleRight, new Color(0.9f, 0.6f, 1f));
            sprintText = Label(hrt, "Sprint", "", 18, TextAnchor.MiddleCenter, new Color(1f, 0.9f, 0.4f));
            var srt = sprintText.rectTransform;
            srt.anchorMin = new Vector2(0.5f, 1f); srt.anchorMax = new Vector2(0.5f, 1f);
            srt.offsetMin = new Vector2(-200f, -96f); srt.offsetMax = new Vector2(200f, -68f);

            announce = Label(hrt, "Announce", "", 22, TextAnchor.MiddleCenter, new Color(1f, 0.95f, 0.7f));
            var art = announce.rectTransform;
            art.anchorMin = new Vector2(0.5f, 0.78f); art.anchorMax = new Vector2(0.5f, 0.78f);
            art.offsetMin = new Vector2(-400f, -20f); art.offsetMax = new Vector2(400f, 20f);

            // Bottom bar
            bottomBar = Panel(hrt, "BottomBar", new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(0f, 0f), new Vector2(0f, 118f), new Color(0.03f, 0.04f, 0.07f, 0.82f));

            // Champion portrait/level + bars on the left
            var left = Panel(bottomBar, "ChampionInfo", new Vector2(0f, 0f), new Vector2(0f, 1f), new Vector2(8f, 6f), new Vector2(250f, -6f), new Color(0f, 0f, 0f, 0f));
            hpFill = Bar(left, "HP", new Vector2(0f, 0.62f), new Vector2(1f, 0.92f), Vector2.zero, Vector2.zero, new Color(0.1f, 0.1f, 0.1f, 0.9f), new Color(0.2f, 0.8f, 0.3f), out hpText);
            manaFill = Bar(left, "Mana", new Vector2(0f, 0.32f), new Vector2(1f, 0.58f), Vector2.zero, Vector2.zero, new Color(0.1f, 0.1f, 0.1f, 0.9f), new Color(0.25f, 0.5f, 1f), out manaText);
            Text xpLabel;
            xpFill = Bar(left, "XP", new Vector2(0f, 0.16f), new Vector2(1f, 0.28f), Vector2.zero, Vector2.zero, new Color(0.1f, 0.1f, 0.1f, 0.9f), new Color(0.75f, 0.55f, 1f), out xpLabel);
            levelText = Label(left, "Level", "Lv 1", 14, TextAnchor.LowerLeft, Color.white);
            goldText = Label(left, "Gold", "500g", 14, TextAnchor.LowerRight, new Color(1f, 0.85f, 0.3f));

            kdaText = Label(hrt, "KDA", "", 16, TextAnchor.UpperRight, Color.white);
            var krt = kdaText.rectTransform;
            krt.anchorMin = new Vector2(1f, 1f); krt.anchorMax = new Vector2(1f, 1f);
            krt.offsetMin = new Vector2(-260f, -40f); krt.offsetMax = new Vector2(-12f, -10f);
            statsText = Label(hrt, "Stats", "", 13, TextAnchor.UpperLeft, new Color(0.85f, 0.9f, 1f));
            var strt = statsText.rectTransform;
            strt.anchorMin = new Vector2(0f, 1f); strt.anchorMax = new Vector2(0f, 1f);
            strt.offsetMin = new Vector2(12f, -90f); strt.offsetMax = new Vector2(260f, -10f);

            BuildAbilityRow();
            BuildInventory();
        }

        void BuildAbilityRow()
        {
            var row = new GameObject("AbilityRow", typeof(RectTransform));
            row.transform.SetParent(bottomBar, false);
            var rt = row.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0.5f, 0f); rt.anchorMax = new Vector2(0.5f, 1f);
            rt.offsetMin = new Vector2(-300f, 6f); rt.offsetMax = new Vector2(300f, -6f);
            var layout = row.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 6f;
            layout.childAlignment = TextAnchor.MiddleCenter;
            layout.childControlWidth = false; layout.childControlHeight = false;

            string[] badges = { "P", "Q", "W", "E", "R", "A", "B", "S" };
            int[] indices = { -1, 0, 1, 2, 3, 10, 11, 12 };
            for (int i = 0; i < badges.Length; i++)
            {
                var ab = new AbilityButton { index = indices[i] };
                var go = new GameObject("Slot_" + badges[i], typeof(RectTransform), typeof(Image), typeof(Button));
                go.transform.SetParent(row.transform, false);
                float size = indices[i] == -1 ? 52f : 64f;
                go.GetComponent<RectTransform>().sizeDelta = new Vector2(size, size);
                go.GetComponent<Image>().color = new Color(0.12f, 0.14f, 0.2f, 1f);
                ab.rect = go.GetComponent<RectTransform>();
                var iconGo = new GameObject("Icon", typeof(RectTransform), typeof(Image));
                iconGo.transform.SetParent(go.transform, false);
                var irt = iconGo.GetComponent<RectTransform>();
                irt.anchorMin = Vector2.zero; irt.anchorMax = Vector2.one; irt.offsetMin = new Vector2(3f, 3f); irt.offsetMax = new Vector2(-3f, -3f);
                ab.icon = iconGo.GetComponent<Image>();
                ab.icon.color = new Color(1f, 1f, 1f, 0.15f);
                ab.icon.raycastTarget = false;
                var cdGo = new GameObject("Cooldown", typeof(RectTransform), typeof(Image));
                cdGo.transform.SetParent(go.transform, false);
                var crt = cdGo.GetComponent<RectTransform>();
                crt.anchorMin = Vector2.zero; crt.anchorMax = Vector2.one; crt.offsetMin = new Vector2(3f, 3f); crt.offsetMax = new Vector2(-3f, -3f);
                ab.cooldown = cdGo.GetComponent<Image>();
                ab.cooldown.color = new Color(0f, 0f, 0f, 0.65f);
                ab.cooldown.type = Image.Type.Filled;
                ab.cooldown.fillMethod = Image.FillMethod.Radial360;
                ab.cooldown.fillOrigin = (int)Image.Origin360.Top;
                ab.cooldown.fillAmount = 0f;
                ab.cooldown.raycastTarget = false;
                ab.cooldownText = Label(go.transform, "CdText", "", 18, TextAnchor.MiddleCenter, Color.white);
                ab.badge = Label(go.transform, "Badge", badges[i], 13, TextAnchor.LowerRight, new Color(1f, 0.95f, 0.7f));
                int idx = indices[i];
                go.GetComponent<Button>().onClick.AddListener(() => OnAbilityButton(idx));
                abilityButtons.Add(ab);
            }
        }

        void BuildInventory()
        {
            var inv = new GameObject("Inventory", typeof(RectTransform));
            inv.transform.SetParent(bottomBar, false);
            var rt = inv.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(1f, 0f); rt.anchorMax = new Vector2(1f, 1f);
            rt.offsetMin = new Vector2(-290f, 6f); rt.offsetMax = new Vector2(-8f, -6f);
            var grid = inv.AddComponent<GridLayoutGroup>();
            grid.cellSize = new Vector2(44f, 44f);
            grid.spacing = new Vector2(4f, 4f);
            grid.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            grid.constraintCount = 6;
            grid.childAlignment = TextAnchor.MiddleRight;
            for (int i = 0; i < ItemDatabase.InventorySize; i++)
            {
                int idx = i;
                var go = new GameObject("Item_" + (i + 1), typeof(RectTransform), typeof(Image), typeof(Button));
                go.transform.SetParent(inv.transform, false);
                go.GetComponent<Image>().color = new Color(0.14f, 0.16f, 0.22f, 1f);
                var lbl = Label(go.transform, "Label", "", 10, TextAnchor.MiddleCenter, Color.white);
                lbl.horizontalOverflow = HorizontalWrapMode.Wrap;
                itemLabels.Add(lbl);
                var icon = go.GetComponent<Image>();
                itemIcons.Add(icon);
                go.GetComponent<Button>().onClick.AddListener(() => { if (shop != null) shop.Toggle(); });
            }
            for (int i = 0; i < 2; i++)
            {
                int idx = i;
                var go = new GameObject(i == 0 ? "HealthPotion" : "ManaPotion", typeof(RectTransform), typeof(Image), typeof(Button));
                go.transform.SetParent(inv.transform, false);
                go.GetComponent<Image>().color = i == 0 ? new Color(0.1f, 0.3f, 0.15f) : new Color(0.1f, 0.18f, 0.35f);
                potionIcons[i] = go.GetComponent<Image>();
                potionCounts[i] = Label(go.transform, "Count", "", 12, TextAnchor.LowerRight, Color.white);
                Label(go.transform, "Key", i == 0 ? "7" : "8", 11, TextAnchor.UpperLeft, new Color(1f, 0.95f, 0.7f));
                go.GetComponent<Button>().onClick.AddListener(() =>
                {
                    var p = match.Player;
                    if (p != null && p.inventory != null) p.inventory.UsePotion(idx);
                });
                var le = go.AddComponent<LayoutElement>();
                le.preferredWidth = 34f; le.preferredHeight = 34f;
            }
            LoadIcon("icons/abilities/item_health_potion.png", potionIcons[0]);
            LoadIcon("icons/abilities/item_mana_potion.png", potionIcons[1]);
        }

        void OnAbilityButton(int idx)
        {
            var p = match.Player;
            if (p == null) return;
            if (idx >= 0 && idx <= 3) p.CastAbility(idx);
            else if (idx == 10) p.AttackNearest();
            else if (idx == 11) p.Recall();
            else if (idx == 12 && shop != null) shop.Toggle();
        }

        void RefreshAbilityIcons(ChampionController p)
        {
            if (p == null || loadedChampion == p.spec.id) return;
            loadedChampion = p.spec.id;
            foreach (var ab in abilityButtons)
            {
                string path = null;
                if (ab.index == -1) path = p.spec.passive.iconPath;
                else if (ab.index >= 0 && ab.index <= 3) path = p.spec.Ability((AbilityKey)(ab.index + 1)).iconPath;
                else if (ab.index == 10) path = "icons/abilities/action_attack.png";
                else if (ab.index == 11) path = "icons/abilities/action_recall.png";
                else if (ab.index == 12) path = "icons/abilities/action_shop.png";
                if (path != null) LoadIcon(path, ab.icon);
            }
        }

        // ------------------------------------------------------------------
        // Champion / mode select
        // ------------------------------------------------------------------
        Text selectInfo;
        readonly List<Button> champButtons = new List<Button>();
        readonly List<Button> modeButtons = new List<Button>();

        void BuildSelect()
        {
            var panel = Panel(root, "ChampionSelect", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, new Color(0.02f, 0.03f, 0.06f, 0.94f));
            selectRoot = panel.gameObject;
            var title = Label(panel, "Title", "CONVOY RIFT", 44, TextAnchor.UpperCenter, new Color(1f, 0.85f, 0.4f));
            title.rectTransform.offsetMin = new Vector2(0f, -80f);

            var modes = new GameObject("Modes", typeof(RectTransform), typeof(HorizontalLayoutGroup));
            modes.transform.SetParent(panel, false);
            var mrt = modes.GetComponent<RectTransform>();
            mrt.anchorMin = new Vector2(0.5f, 1f); mrt.anchorMax = new Vector2(0.5f, 1f);
            mrt.offsetMin = new Vector2(-420f, -140f); mrt.offsetMax = new Vector2(420f, -90f);
            var ml = modes.GetComponent<HorizontalLayoutGroup>();
            ml.spacing = 12f; ml.childAlignment = TextAnchor.MiddleCenter; ml.childControlWidth = false; ml.childControlHeight = false;
            foreach (var mode in new[] { GameMode.TwoVTwo, GameMode.ThreeVThree, GameMode.FiveVFive })
            {
                var mm = mode;
                var b = MakeButton(modes.transform, "Mode_" + mode, MapDatabase.Label(mode), new Vector2(250f, 44f), new Color(0.15f, 0.2f, 0.32f), () => { SelectedMode = mm; RefreshSelect(); });
                modeButtons.Add(b);
            }

            var gridGo = new GameObject("Champions", typeof(RectTransform), typeof(GridLayoutGroup));
            gridGo.transform.SetParent(panel, false);
            var grt = gridGo.GetComponent<RectTransform>();
            grt.anchorMin = new Vector2(0.5f, 0.5f); grt.anchorMax = new Vector2(0.5f, 0.5f);
            grt.offsetMin = new Vector2(-440f, -190f); grt.offsetMax = new Vector2(440f, 110f);
            var grid = gridGo.GetComponent<GridLayoutGroup>();
            grid.cellSize = new Vector2(166f, 86f);
            grid.spacing = new Vector2(8f, 8f);
            grid.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            grid.constraintCount = 5;
            grid.childAlignment = TextAnchor.MiddleCenter;
            foreach (var c in ChampionDatabase.All)
            {
                var cc = c;
                var b = MakeButton(gridGo.transform, "Champ_" + c.id, c.name + "\n<size=12>" + c.role + "</size>", new Vector2(166f, 86f), c.primary * 0.8f, () => { SelectedChampion = cc.id; RefreshSelect(); });
                var lbl = b.GetComponentInChildren<Text>();
                if (lbl != null) lbl.supportRichText = true;
                var iconGo = new GameObject("Portrait", typeof(RectTransform), typeof(Image));
                iconGo.transform.SetParent(b.transform, false);
                var irt = iconGo.GetComponent<RectTransform>();
                irt.anchorMin = new Vector2(0f, 0f); irt.anchorMax = new Vector2(0f, 1f);
                irt.offsetMin = new Vector2(4f, 6f); irt.offsetMax = new Vector2(60f, -6f);
                var img = iconGo.GetComponent<Image>();
                img.raycastTarget = false;
                img.color = new Color(1f, 1f, 1f, 0f);
                LoadIcon("icons/abilities/" + c.id + "_P.png", img);
                champButtons.Add(b);
            }

            selectInfo = Label(panel, "Info", "", 16, TextAnchor.LowerCenter, Color.white);
            selectInfo.rectTransform.offsetMax = new Vector2(0f, -520f);
            selectInfo.horizontalOverflow = HorizontalWrapMode.Wrap;

            var start = MakeButton(panel, "Start", "START MATCH", new Vector2(260f, 56f), new Color(0.75f, 0.5f, 0.1f), () =>
            {
                if (onStartMatch != null) onStartMatch(SelectedMode, SelectedChampion);
            });
            var srt = start.GetComponent<RectTransform>();
            srt.anchorMin = new Vector2(0.5f, 0f); srt.anchorMax = new Vector2(0.5f, 0f);
            srt.anchoredPosition = new Vector2(0f, 50f);
            RefreshSelect();
        }

        void RefreshSelect()
        {
            var modes = new[] { GameMode.TwoVTwo, GameMode.ThreeVThree, GameMode.FiveVFive };
            for (int i = 0; i < modeButtons.Count; i++)
                modeButtons[i].GetComponent<Image>().color = modes[i] == SelectedMode ? new Color(0.75f, 0.5f, 0.1f) : new Color(0.15f, 0.2f, 0.32f);
            var all = ChampionDatabase.All;
            for (int i = 0; i < champButtons.Count; i++)
            {
                bool sel = all[i].id == SelectedChampion;
                champButtons[i].GetComponent<Image>().color = sel ? Color.Lerp(all[i].primary, Color.white, 0.35f) : all[i].primary * 0.7f;
            }
            var c = ChampionDatabase.Get(SelectedChampion);
            if (selectInfo != null)
                selectInfo.text = c.name + " - " + c.title + " (" + c.role + ")\nPassive: " + c.passive.name + " - " + c.passive.description +
                    "\nQ: " + c.q.name + "   W: " + c.w.name + "   E: " + c.e.name + "   R: " + c.r.name;
        }

        void BuildEnd()
        {
            var panel = Panel(root, "EndScreen", new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-260f, -120f), new Vector2(260f, 120f), new Color(0.02f, 0.03f, 0.06f, 0.92f));
            endRoot = panel.gameObject;
            endText = Label(panel, "EndText", "", 36, TextAnchor.UpperCenter, new Color(1f, 0.9f, 0.5f));
            endText.rectTransform.offsetMin = new Vector2(0f, -90f);
            var b = MakeButton(panel, "Again", "BACK TO SELECT", new Vector2(220f, 48f), new Color(0.2f, 0.35f, 0.6f), () => { ShowSelect(); if (onReturnToSelect != null) onReturnToSelect(); });
            b.GetComponent<RectTransform>().anchoredPosition = new Vector2(0f, -60f);
            endRoot.SetActive(false);
        }

        public void ShowSelect()
        {
            if (selectRoot != null) selectRoot.SetActive(true);
            if (hudRoot != null) hudRoot.SetActive(false);
            if (endRoot != null) endRoot.SetActive(false);
            if (shop != null) shop.Close();
        }

        public void ShowHud()
        {
            if (selectRoot != null) selectRoot.SetActive(false);
            if (hudRoot != null) hudRoot.SetActive(true);
            if (endRoot != null) endRoot.SetActive(false);
            loadedChampion = null;
        }

        public bool SelectVisible { get { return selectRoot != null && selectRoot.activeSelf; } }

        public bool IsPointerOverUI(Vector2 screen)
        {
            if (EventSystem.current == null) return false;
            return EventSystem.current.IsPointerOverGameObject() || (Input.touchCount > 0 && EventSystem.current.IsPointerOverGameObject(Input.GetTouch(0).fingerId));
        }

        static string TimeStr(float s)
        {
            int t = Mathf.Max(0, Mathf.FloorToInt(s));
            return (t / 60).ToString("00") + ":" + (t % 60).ToString("00");
        }

        int lastW, lastH;
        void ApplyResponsive()
        {
            if (Screen.width == lastW && Screen.height == lastH) return;
            lastW = Screen.width; lastH = Screen.height;
            bool portrait = Screen.height > Screen.width;
            bool narrow = portrait || Screen.width < 900;
            if (bottomBar != null)
            {
                bottomBar.offsetMax = new Vector2(0f, narrow ? 196f : 118f);
                var info = bottomBar.Find("ChampionInfo") as RectTransform;
                var row = bottomBar.Find("AbilityRow") as RectTransform;
                var inv = bottomBar.Find("Inventory") as RectTransform;
                if (narrow)
                {
                    if (row != null) { row.anchorMin = new Vector2(0f, 0.5f); row.anchorMax = new Vector2(1f, 1f); row.offsetMin = new Vector2(4f, 2f); row.offsetMax = new Vector2(-4f, -2f); }
                    if (info != null) { info.anchorMin = new Vector2(0f, 0f); info.anchorMax = new Vector2(0.42f, 0.5f); info.offsetMin = new Vector2(6f, 4f); info.offsetMax = new Vector2(-4f, -2f); }
                    if (inv != null) { inv.anchorMin = new Vector2(0.42f, 0f); inv.anchorMax = new Vector2(1f, 0.5f); inv.offsetMin = new Vector2(4f, 4f); inv.offsetMax = new Vector2(-6f, -2f); }
                }
                else
                {
                    if (row != null) { row.anchorMin = new Vector2(0.5f, 0f); row.anchorMax = new Vector2(0.5f, 1f); row.offsetMin = new Vector2(-300f, 6f); row.offsetMax = new Vector2(300f, -6f); }
                    if (info != null) { info.anchorMin = new Vector2(0f, 0f); info.anchorMax = new Vector2(0f, 1f); info.offsetMin = new Vector2(8f, 6f); info.offsetMax = new Vector2(250f, -6f); }
                    if (inv != null) { inv.anchorMin = new Vector2(1f, 0f); inv.anchorMax = new Vector2(1f, 1f); inv.offsetMin = new Vector2(-290f, 6f); inv.offsetMax = new Vector2(-8f, -6f); }
                }
            }
        }

        void Update()
        {
            ApplyResponsive();
            if (match == null || hudRoot == null || !hudRoot.activeSelf) return;
            var p = match.Player;
            clock.text = TimeStr(match.MatchTime);
            announce.text = match.AnnouncementTimer > 0f ? match.Announcement : "";
            if (match.Mobs != null)
            {
                waveText.text = "  Next wave: " + Mathf.CeilToInt(match.Mobs.NextWaveIn) + "s";
                bossText.text = match.Mobs.behemothAlive ? "Jungle Boss: ALIVE  " : "Jungle Boss: " + TimeStr(match.Mobs.NextBossIn) + "  ";
            }
            float sprint = Mathf.Max(0f, ChampionController.OpeningSprintSeconds - match.MatchTime);
            sprintText.text = sprint > 0f ? "OPENING SPRINT " + sprint.ToString("0.0") + "s" : "";
            if (p == null) return;
            RefreshAbilityIcons(p);

            hpFill.fillAmount = p.maxHp > 0f ? p.hp / p.maxHp : 0f;
            manaFill.fillAmount = p.maxMana > 0f ? p.mana / p.maxMana : 0f;
            xpFill.fillAmount = p.level >= ChampionDatabase.MaxLevel ? 1f : (p.xpToNext > 0f ? p.xp / p.xpToNext : 0f);
            hpText.text = Mathf.CeilToInt(p.hp) + " / " + Mathf.CeilToInt(p.maxHp) + (p.alive ? "" : "  (respawn " + Mathf.CeilToInt(p.respawnTimer) + "s)");
            manaText.text = Mathf.CeilToInt(p.mana) + " / " + Mathf.CeilToInt(p.maxMana);
            levelText.text = "Lv " + p.level + (p.level >= ChampionDatabase.MaxLevel ? " (MAX)" : "");
            goldText.text = (p.inventory != null ? p.inventory.gold : 0) + "g";
            kdaText.text = p.kills + " / " + p.deaths + " / " + p.assists + "   CS " + p.cs;
            statsText.text = p.spec.name + " - " + p.spec.role + "\nAD " + Mathf.RoundToInt(p.ad) + "   AP " + Mathf.RoundToInt(p.ap) +
                "\nArmor " + Mathf.RoundToInt(p.armor) + "   MR " + Mathf.RoundToInt(p.mr) + (p.inBushId != null ? "\nHidden in stealth grass" : "");

            foreach (var ab in abilityButtons)
            {
                if (ab.index >= 0 && ab.index <= 3)
                {
                    var a = p.spec.Ability((AbilityKey)(ab.index + 1));
                    float cd = p.cooldowns[ab.index];
                    ab.cooldown.fillAmount = a.cooldown > 0f ? Mathf.Clamp01(cd / a.cooldown) : 0f;
                    bool locked = ab.index == 3 && p.level < 6;
                    ab.cooldownText.text = locked ? "Lv6" : cd > 0.05f ? Mathf.CeilToInt(cd).ToString() : "";
                }
            }
            if (p.inventory != null)
            {
                for (int i = 0; i < itemLabels.Count; i++)
                {
                    var s = p.inventory.slots[i];
                    itemLabels[i].text = s.Empty ? "" : ShortName(s.item.name);
                    itemIcons[i].color = s.Empty ? new Color(0.14f, 0.16f, 0.22f, 1f) : ParseColor(s.item.color);
                }
                for (int i = 0; i < 2; i++)
                {
                    var s = p.inventory.potions[i];
                    potionCounts[i].text = s.Empty ? "" : s.count.ToString();
                }
            }

            if (!match.Running && match.Winner != Team.Neutral && endRoot != null && !endRoot.activeSelf)
            {
                endRoot.SetActive(true);
                endText.text = match.Winner == p.team ? "VICTORY" : "DEFEAT";
            }
        }

        static string ShortName(string n)
        {
            var parts = n.Split(' ');
            string s = "";
            foreach (var w in parts) if (w.Length > 0) s += w[0];
            return s;
        }

        static Color ParseColor(string hex)
        {
            Color c;
            return ColorUtility.TryParseHtmlString(hex, out c) ? c : Color.gray;
        }
    }
}
