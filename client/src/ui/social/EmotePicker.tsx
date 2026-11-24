import { useEffect, useState } from 'react';
import { EMOTE_COOLDOWN_MS, QUICK_EMOTES, type QuickEmoteId } from './emotes';

interface Props {
  /** Fires when the player picks a phrase. Local-only today — see handoff for the server message Codex needs to add. */
  onSend: (id: QuickEmoteId) => void;
  muted: boolean;
  onToggleMute: () => void;
}

export function EmotePicker({ onSend, muted, onToggleMute }: Props) {
  const [open, setOpen] = useState(false);
  const [readyAt, setReadyAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (readyAt <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [readyAt]);

  const onCooldown = now < readyAt;
  const cooldownPct = onCooldown ? Math.max(0, Math.min(1, (readyAt - now) / EMOTE_COOLDOWN_MS)) : 0;

  const pick = (id: QuickEmoteId) => {
    if (muted || onCooldown) return;
    onSend(id);
    setReadyAt(Date.now() + EMOTE_COOLDOWN_MS);
    setNow(Date.now());
    setOpen(false);
  };

  return (
    <div className="emote-picker">
      <button
        type="button"
        className="emote-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="빠른 메시지"
        disabled={muted}
      >
        💬
        {onCooldown && <span className="emote-cooldown-ring" style={{ ['--pct' as string]: cooldownPct }} />}
      </button>
      <button type="button" className={`emote-mute ${muted ? 'muted' : ''}`} onClick={onToggleMute} aria-pressed={muted}>
        {muted ? '알림 끔' : '알림 켬'}
      </button>
      {open && (
        <div className="emote-menu" role="menu">
          {QUICK_EMOTES.map((e) => (
            <button key={e.id} role="menuitem" onClick={() => pick(e.id)} disabled={muted || onCooldown}>
              {e.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
