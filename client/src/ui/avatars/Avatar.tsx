import { useState } from 'react';

// Keep persisted account IDs unchanged; only their visual representation moves.
const ACCOUNT_PORTRAITS: Record<string, number> = {
  'ball-white': 0,
  'ball-yellow': 1,
  'ball-red': 2,
  'cue-fox': 3,
  'ball-blue': 4,
  'ball-green': 5,
  'ball-purple': 6,
  'cue-otter': 7,
  'cue-owl': 8,
  'cue-wolf': 9,
};

function portraitIndex(seed: string): number {
  if (seed in ACCOUNT_PORTRAITS) return ACCOUNT_PORTRAITS[seed];
  let hash = 0;
  for (const char of seed || 'damapan') hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 10;
}

export function Avatar({ seed, size = 26, className = '' }: { seed: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const index = portraitIndex(seed);
  return (
    <span className={`avatar-icon ${className}`} style={{ width: size, height: size }} role="img" aria-label="플레이어 아바타">
      {failed ? (
        <span className="avatar-fallback" aria-hidden="true">{(seed || '다').slice(0, 1).toUpperCase()}</span>
      ) : (
        <img
          src="/avatars/portrait-sheet.png"
          alt=""
          draggable={false}
          loading="eager"
          onError={() => setFailed(true)}
          style={{ left: `${-(index % 5) * 100}%`, top: `${-Math.floor(index / 5) * 100}%` }}
        />
      )}
    </span>
  );
}
