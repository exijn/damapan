/** Predefined, friendly, mildly teasing one-liners. No insults, nothing targeted at a player's skill. */
export const QUICK_EMOTES = [
  { id: 'good-shot', label: '오~ 굿샷~~' },
  { id: 'fluke', label: '뽀록 같은데...' },
  { id: 'no-way', label: 'ㅋㅋㅋ 되겠냐?' },
  { id: 'eventually', label: '30번 더 왔다 갔다 하면 들어갈 듯' },
  { id: 'hard-game', label: '당구가... 어렵나..?' },
  { id: 'respect', label: '이건 인정.' },
  { id: 'first-time', label: '당구 처음임?' },
  { id: 'too-slow', label: '도대체 언제 쳐?' },
  { id: 'cue-waiting', label: '큐 잡은 지 꽤 됐는데요?' },
  { id: 'ball-waiting', label: '공도 기다리는 중이에요.' },
  { id: 'about-to-shoot', label: '이제 진짜 치는 거죠?' },
] as const;

export type QuickEmoteId = (typeof QUICK_EMOTES)[number]['id'];

export const EMOTE_COOLDOWN_MS = 2000;

export function emoteLabel(id: QuickEmoteId): string {
  return QUICK_EMOTES.find((e) => e.id === id)?.label ?? id;
}
