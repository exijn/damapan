/** Predefined, friendly, mildly teasing one-liners. No insults, nothing targeted at a player's skill. */
export const QUICK_EMOTES = [
  { id: 'nice-shot', label: '나이스 샷!' },
  { id: 'lucky', label: '운이 좋았어요 ㅎㅎ' },
  { id: 'again', label: '한 번 더 갑니다' },
  { id: 'oof', label: '아깝다!' },
  { id: 'gg', label: '즐거운 경기였어요' },
  { id: 'focus', label: '집중 중...' },
] as const;

export type QuickEmoteId = (typeof QUICK_EMOTES)[number]['id'];

export const EMOTE_COOLDOWN_MS = 4000;

export function emoteLabel(id: QuickEmoteId): string {
  return QUICK_EMOTES.find((e) => e.id === id)?.label ?? id;
}
