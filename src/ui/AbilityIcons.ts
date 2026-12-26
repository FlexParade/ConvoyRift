/**
 * CONVOY RIFT — Illustrated ability icon artwork lookup (Art & UI).
 *
 * 75 champion ability icons (15 champions x Passive/Q/W/E/R) + 5 action/item icons,
 * 128x128 painted PNGs in <root>/assets/icons/abilities/.
 *
 * Subpath safety: URLs are resolved against the document URL (<base href> if present),
 * so they work with Vite's relative base ('./') on http://localhost:5173/,
 * https://<user>.github.io/ConvoyRift/ and any other sub-folder deployment.
 */

export type IconSlot = 'P' | 'Q' | 'W' | 'E' | 'R';
export type ActionIcon = 'attack' | 'recall' | 'shop' | 'health_potion' | 'mana_potion';

export const ICON_CHAMPION_IDS: readonly string[] = [
  'kaelen', 'vespera', 'bramwell', 'sera', 'jettrix', 'mordekai', 'nyxia', 'orin',
  'taliah', 'garrick', 'lyra', 'zephyr', 'korr', 'vexel', 'solstice',
];

const KNOWN = new Set(ICON_CHAMPION_IDS);

const ACTION_FILES: Record<ActionIcon, string> = {
  attack: 'action_attack',
  recall: 'action_recall',
  shop: 'action_shop',
  health_potion: 'item_health_potion',
  mana_potion: 'item_mana_potion',
};

function assetRoot(): string {
  if (typeof document !== 'undefined') {
    try { return new URL('.', document.baseURI).href; } catch { /* fall through */ }
  }
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return base.endsWith('/') ? base : base + '/';
}

function iconUrl(file: string): string {
  return assetRoot() + 'assets/icons/abilities/' + file + '.png';
}

/** Normalizes ids/names such as 'Kaelen', 'kaelen', 'KAELEN ' to a known icon champion id (or null). */
export function iconChampionId(idOrName: string | null | undefined): string | null {
  if (!idOrName) return null;
  const k = String(idOrName).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return KNOWN.has(k) ? k : null;
}

export function abilityIconUrl(championId: string | null | undefined, slot: IconSlot, championName?: string): string | null {
  const id = iconChampionId(championId) ?? iconChampionId(championName);
  return id ? iconUrl(id + '_' + slot) : null;
}

export function actionIconUrl(action: ActionIcon): string {
  return iconUrl(ACTION_FILES[action]);
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** <img> markup for a champion ability icon, or null when the champion has no artwork. */
export function abilityIconMarkup(championId: string | null | undefined, slot: IconSlot, championName?: string): string | null {
  const url = abilityIconUrl(championId, slot, championName);
  return url ? '<img class="cr-ability-art" src="' + escapeAttr(url) + '" alt="" draggable="false" decoding="async">' : null;
}

export function actionIconMarkup(action: ActionIcon): string {
  return '<img class="cr-ability-art" src="' + escapeAttr(actionIconUrl(action)) + '" alt="" draggable="false" decoding="async">';
}

/** True when a gameplay-provided icon string is a real image (URL / path / data URI) rather than a glyph. */
export function isImageIcon(icon: string | undefined | null): boolean {
  if (!icon) return false;
  return /^(?:https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/.test(icon) || /\.(png|jpe?g|webp|svg|gif)$/i.test(icon);
}
