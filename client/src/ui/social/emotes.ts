/** Predefined, friendly, mildly teasing one-liners. No insults, nothing targeted at a player's skill. */
export const QUICK_EMOTES = [
  { id: 'good-shot', label: '오~ 굿샷~~' },
  { id: 'fluke', label: '뽀록 같은데...' },
  { id: 'no-way', label: 'ㅋㅋㅋ 되겠냐?' },
  { id: 'eventually', label: '30번 더 왔다 갔다 하면 들어갈 듯' },
  { id: 'hard-game', label: '당구가... 어렵나..?' },
  { id: 'respect', label: '이건 인정.' },
  { id: 'first-time', label: '당구 처음임?' },
] as const;

export type QuickEmoteId = (typeof QUICK_EMOTES)[number]['id'];

export const EMOTE_COOLDOWN_MS = 4000;

export function emoteLabel(id: QuickEmoteId): string {
  return QUICK_EMOTES.find((e) => e.id === id)?.label ?? id;
}
