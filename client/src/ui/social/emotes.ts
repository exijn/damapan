/** Predefined, friendly, mildly teasing one-liners. No insults, nothing targeted at a player's skill. */
export const QUICK_EMOTES = [
  { id: 'nice-shot', label: '나이스 샷!' },
  { id: 'lucky', label: '운이 좋았어요 ㅎㅎ' },
  { id: 'again', label: '한 번 더 갑니다' },
  { id: 'oof', label: '아깝다!' },
  { id: 'gg', label: '즐거운 경기였어요' },
  { id: 'focus', label: '집중 중...' },
  { id: 'confident', label: '괜찮아요, 다음 공은 제가 더 긴장할게요.' },
  { id: 'dramatic', label: '방금 샷은 당구대도 예상 못 한 전개네요.' },
  { id: 'almost', label: '아... 거의 들어갈 뻔했는데요. 진짜 거의!' },
  { id: 'remember', label: '좋아요, 점수판에 기억해둘게요.' },
  { id: 'quick-turn', label: '덕분에 제 차례가 빨리 왔네요 🙂' },
] as const;

export type QuickEmoteId = (typeof QUICK_EMOTES)[number]['id'];

export const EMOTE_COOLDOWN_MS = 4000;

export function emoteLabel(id: QuickEmoteId): string {
  return QUICK_EMOTES.find((e) => e.id === id)?.label ?? id;
}
