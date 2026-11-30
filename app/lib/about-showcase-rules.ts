// Rules for the homepage ABOUT WEVE cards (spec docs/superpowers/specs/2026-11-30-about-showcase-design.md).
// Plain constants and pure helpers only (no Next.js imports), so Node tests can load this file directly.

/** A card stays selected this long before the next one is picked. */
export const ABOUT_ROTATE_MS = 6000;

export const ABOUT_IMAGE_FIELDS = ['aboutImage1', 'aboutImage2', 'aboutImage3'] as const;
export type AboutImageField = (typeof ABOUT_IMAGE_FIELDS)[number];

export const ABOUT_CAPTION_FIELDS = ['aboutImage1Caption', 'aboutImage2Caption', 'aboutImage3Caption'] as const;
export type AboutCaptionField = (typeof ABOUT_CAPTION_FIELDS)[number];

/** The three cards, in order; the homepage and the manager's 소개 카드 사진 block both use them. */
export const ABOUT_CARD_TITLES = ['현장을 직접 보는 관리', '사진으로 확인하는 완성도', '생활 동선을 먼저 고려'] as const;

/** What the small line under each built-in scene says. */
export const ABOUT_SCENE_CAPTIONS = ['실제 시공 · 수원상가주택 주방', '고객 진행 현황 화면 예시', '평면 예시 · 34평'] as const;

export type AboutSceneIndex = 0 | 1 | 2;

export type AboutSlot = { kind: 'scene'; scene: AboutSceneIndex; caption: string } | { kind: 'photo'; src: string; caption: string };

export type AboutSlotSettings = Partial<Record<AboutImageField | AboutCaptionField, string | null | undefined>>;

/** The card after `index`; anything that is not a card number starts over at the first card. */
export function nextAboutIndex(index: number, count: number = ABOUT_IMAGE_FIELDS.length): number {
  if (!Number.isInteger(index) || index < 0 || index >= count) return 0;
  return (index + 1) % count;
}

const clean = (value: string | null | undefined) => (typeof value === 'string' ? value.trim() : '');

/**
 * One slot per card: the photo staff uploaded in the manager (with the caption they wrote, or none), otherwise the card's
 * built-in scene with its own caption. A caption without a photo changes nothing.
 */
export function aboutSlots(settings: AboutSlotSettings): AboutSlot[] {
  return ABOUT_IMAGE_FIELDS.map((field, index) => {
    const src = clean(settings[field]);
    if (src) return { kind: 'photo', src, caption: clean(settings[ABOUT_CAPTION_FIELDS[index]]) };
    return { kind: 'scene', scene: index as AboutSceneIndex, caption: ABOUT_SCENE_CAPTIONS[index] };
  });
}

/** The about photo fields a settings PATCH asks to remove (`clearImages`); any other name is ignored. */
export function readClearAboutImages(value: unknown): AboutImageField[] {
  if (!Array.isArray(value)) return [];
  return ABOUT_IMAGE_FIELDS.filter((field) => value.includes(field));
}
