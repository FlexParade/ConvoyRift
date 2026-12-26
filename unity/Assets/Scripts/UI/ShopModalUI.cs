using System.Collections.Generic;
using ConvoyRift.Core;
using ConvoyRift.Data;
using UnityEngine;
using UnityEngine.UI;

namespace ConvoyRift.UI
{
    /// <summary>In-match item shop: all flat and percentage items plus Health / Mana potions. Buy into 6 item slots or the 2 potion slots; sell for 70%.</summary>
    public class ShopModalUI : MonoBehaviour
    {
        public MatchManager match;
        GameObject modal;
        RectTransform list;
        Text goldText, message;
        Font font;
        readonly List<Button> buyButtons = new List<Button>();

        public bool IsOpen { get { return modal != null && modal.activeSelf; } }

        public void Build(MatchManager m, Transform canvasRoot)
        {
            match = m;
            font = null;
            try { font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch (System.Exception) { }
            if (font == null) { try { font = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch (System.Exception) { } }

            var go = new GameObject("ShopModal", typeof(RectTransform), typeof(Image));
            go.transform.SetParent(canvasRoot, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0.5f, 0.5f); rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.offsetMin = new Vector2(-420f, -280f); rt.offsetMax = new Vector2(420f, 280f);
            go.GetComponent<Image>().color = new Color(0.03f, 0.04f, 0.08f, 0.96f);
            modal = go;

            var title = MakeText(go.transform, "ITEM SHOP", 28, TextAnchor.MiddleLeft, new Color(1f, 0.85f, 0.4f));
            Place(title.rectTransform, new Vector2(0f, 1f), new Vector2(0.5f, 1f), new Vector2(20f, -56f), new Vector2(0f, -8f));
            goldText = MakeText(go.transform, "", 22, TextAnchor.MiddleRight, new Color(1f, 0.85f, 0.3f));
            Place(goldText.rectTransform, new Vector2(0.5f, 1f), new Vector2(1f, 1f), new Vector2(0f, -56f), new Vector2(-80f, -8f));
            message = MakeText(go.transform, "Items can be bought anywhere. Percentage items scale with your own stats.", 14, TextAnchor.MiddleLeft, new Color(0.8f, 0.85f, 0.95f));
            Place(message.rectTransform, new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(20f, 8f), new Vector2(-20f, 36f));

            var close = new GameObject("Close", typeof(RectTransform), typeof(Image), typeof(Button));
            close.transform.SetParent(go.transform, false);
            var crt = close.GetComponent<RectTransform>();
            crt.anchorMin = new Vector2(1f, 1f); crt.anchorMax = new Vector2(1f, 1f);
            crt.offsetMin = new Vector2(-64f, -52f); crt.offsetMax = new Vector2(-12f, -8f);
            close.GetComponent<Image>().color = new Color(0.5f, 0.15f, 0.15f);
            var ct = MakeText(close.transform, "X", 22, TextAnchor.MiddleCenter, Color.white);
            close.GetComponent<Button>().onClick.AddListener(Close);

            var scrollGo = new GameObject("Scroll", typeof(RectTransform), typeof(Image), typeof(ScrollRect), typeof(RectMask2D));
            scrollGo.transform.SetParent(go.transform, false);
            var srt = scrollGo.GetComponent<RectTransform>();
            srt.anchorMin = Vector2.zero; srt.anchorMax = Vector2.one;
            srt.offsetMin = new Vector2(16f, 40f); srt.offsetMax = new Vector2(-16f, -62f);
            scrollGo.GetComponent<Image>().color = new Color(0f, 0f, 0f, 0.25f);

            var content = new GameObject("Content", typeof(RectTransform), typeof(GridLayoutGroup), typeof(ContentSizeFitter));
            content.transform.SetParent(scrollGo.transform, false);
            list = content.GetComponent<RectTransform>();
            list.anchorMin = new Vector2(0f, 1f); list.anchorMax = new Vector2(1f, 1f);
            list.pivot = new Vector2(0.5f, 1f);
            list.offsetMin = Vector2.zero; list.offsetMax = Vector2.zero;
            var grid = content.GetComponent<GridLayoutGroup>();
            grid.cellSize = new Vector2(390f, 92f);
            grid.spacing = new Vector2(10f, 8f);
            grid.padding = new RectOffset(8, 8, 8, 8);
            grid.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            grid.constraintCount = 2;
            content.GetComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            var scroll = scrollGo.GetComponent<ScrollRect>();
            scroll.content = list;
            scroll.horizontal = false;
            scroll.vertical = true;

            foreach (var item in ItemDatabase.All) AddItemRow(item);
            modal.SetActive(false);
        }

        static void Place(RectTransform rt, Vector2 aMin, Vector2 aMax, Vector2 oMin, Vector2 oMax)
        {
            rt.anchorMin = aMin; rt.anchorMax = aMax; rt.offsetMin = oMin; rt.offsetMax = oMax;
        }

        Text MakeText(Transform parent, string text, int size, TextAnchor anchor, Color color)
        {
            var go = new GameObject("Text", typeof(RectTransform), typeof(Text));
            go.transform.SetParent(parent, false);
            var t = go.GetComponent<Text>();
            t.font = font; t.text = text; t.fontSize = size; t.alignment = anchor; t.color = color;
            t.raycastTarget = false;
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            return t;
        }

        void AddItemRow(ShopItem item)
        {
            var row = new GameObject("Shop_" + item.id, typeof(RectTransform), typeof(Image));
            row.transform.SetParent(list, false);
            Color c;
            if (!ColorUtility.TryParseHtmlString(item.color, out c)) c = Color.gray;
            row.GetComponent<Image>().color = new Color(c.r * 0.25f, c.g * 0.25f, c.b * 0.25f, 0.95f);

            var swatch = new GameObject("Swatch", typeof(RectTransform), typeof(Image));
            swatch.transform.SetParent(row.transform, false);
            var sw = swatch.GetComponent<RectTransform>();
            sw.anchorMin = new Vector2(0f, 0f); sw.anchorMax = new Vector2(0f, 1f);
            sw.offsetMin = new Vector2(6f, 8f); sw.offsetMax = new Vector2(14f, -8f);
            swatch.GetComponent<Image>().color = c;

            var name = MakeText(row.transform, item.name + "  <color=#ffd966>" + item.cost + "g</color>", 18, TextAnchor.UpperLeft, Color.white);
            name.supportRichText = true;
            Place(name.rectTransform, new Vector2(0f, 0.62f), new Vector2(1f, 1f), new Vector2(22f, 0f), new Vector2(-96f, -4f));
            var desc = MakeText(row.transform, item.description, 12, TextAnchor.UpperLeft, new Color(0.85f, 0.88f, 0.95f));
            Place(desc.rectTransform, new Vector2(0f, 0f), new Vector2(1f, 0.62f), new Vector2(22f, 4f), new Vector2(-96f, 0f));

            var buy = new GameObject("Buy", typeof(RectTransform), typeof(Image), typeof(Button));
            buy.transform.SetParent(row.transform, false);
            var brt = buy.GetComponent<RectTransform>();
            brt.anchorMin = new Vector2(1f, 0.5f); brt.anchorMax = new Vector2(1f, 0.5f);
            brt.offsetMin = new Vector2(-88f, -22f); brt.offsetMax = new Vector2(-8f, 22f);
            buy.GetComponent<Image>().color = new Color(0.2f, 0.45f, 0.25f);
            MakeText(buy.transform, "BUY", 16, TextAnchor.MiddleCenter, Color.white);
            string id = item.id;
            buy.GetComponent<Button>().onClick.AddListener(() => Buy(id));
            buyButtons.Add(buy.GetComponent<Button>());
        }

        void Buy(string id)
        {
            var p = match != null ? match.Player : null;
            if (p == null || p.inventory == null) return;
            var item = ItemDatabase.Get(id);
            if (p.inventory.Buy(id)) message.text = "Purchased " + item.name + ".";
            else if (p.inventory.gold < item.cost) message.text = "Not enough gold for " + item.name + ".";
            else message.text = item.consumable ? "Potion slot is full." : "All 6 item slots are full.";
        }

        public void Toggle()
        {
            if (modal == null) return;
            modal.SetActive(!modal.activeSelf);
        }

        public void Close() { if (modal != null) modal.SetActive(false); }

        void Update()
        {
            if (match == null) return;
            if (Gameplay.GameInput.KeyDown(KeyCode.P)) Toggle();
            if (Gameplay.GameInput.GamepadButtonDown(5)) Toggle();
            if (IsOpen && match.Player != null && match.Player.inventory != null)
                goldText.text = match.Player.inventory.gold + " gold";
        }
    }
}
