/**
 * Original, hand-drawn flat-icon avatars built from the same circle-and-dots
 * motif as the damapan logo (see Brand.tsx). Not copied from any reference
 * game or third-party asset. `seed` picks a deterministic color+face variant
 * so the same player always renders the same avatar without needing a
 * server-assigned id — see client-ui-handoff notes for how Codex can later
 * replace this with a real chosen/stored avatarId.
 */

const PALETTE = [
  { base: '#c3473b', ring: '#7d2a22' }, // red
  { base: '#e9c84f', ring: '#8a6a1f' }, // yellow
  { base: '#17684d', ring: '#0c3a2a' }, // felt green
  { base: '#3b6fc3', ring: '#1f3f7d' }, // blue
  { base: '#8f4fc9', ring: '#54277d' }, // violet
  { base: '#d97b2e', ring: '#7d4214' }, // amber
  { base: '#2e9f9c', ring: '#135c59' }, // teal
  { base: '#c94f8a', ring: '#7d2854' }, // pink
] as const;

type Face = 'happy' | 'focus' | 'wink' | 'cool';
const FACES: Face[] = ['happy', 'focus', 'wink', 'cool'];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}

export function avatarVariant(seed: string): { colorIndex: number; face: Face } {
  const h = hashSeed(seed || 'damapan');
  return { colorIndex: h % PALETTE.length, face: FACES[Math.floor(h / PALETTE.length) % FACES.length] };
}

export function Avatar({ seed, size = 26, className = '' }: { seed: string; size?: number; className?: string }) {
  const { colorIndex, face } = avatarVariant(seed);
  const { base, ring } = PALETTE[colorIndex];

  return (
    <svg
      className={`avatar-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="플레이어 아바타"
    >
      <circle cx="24" cy="24" r="22" fill={base} stroke={ring} strokeWidth="2" />
      {face === 'happy' && (
        <>
          <circle cx="16.5" cy="20" r="3.1" fill="#1b1b16" />
          <circle cx="31.5" cy="20" r="3.1" fill="#1b1b16" />
          <path d="M14 29c3 4 17 4 20 0" stroke="#1b1b16" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      )}
      {face === 'focus' && (
        <>
          <rect x="13" y="18.5" width="7" height="3" rx="1.5" fill="#1b1b16" />
          <rect x="28" y="18.5" width="7" height="3" rx="1.5" fill="#1b1b16" />
          <path d="M17 30h14" stroke="#1b1b16" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      )}
      {face === 'wink' && (
        <>
          <path d="M13.5 20.5l6 0" stroke="#1b1b16" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="31.5" cy="20" r="3.1" fill="#1b1b16" />
          <path d="M14.5 28c3.5 5 16.5 5 20 0" stroke="#1b1b16" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      )}
      {face === 'cool' && (
        <>
          <rect x="12" y="17.5" width="11" height="5.5" rx="2.5" fill="#1b1b16" />
          <rect x="25" y="17.5" width="11" height="5.5" rx="2.5" fill="#1b1b16" />
          <rect x="22.5" y="19" width="3" height="2" fill="#1b1b16" />
          <path d="M16 30h16" stroke="#1b1b16" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
