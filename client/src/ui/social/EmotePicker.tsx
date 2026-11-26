import { useEffect, useRef, useState } from 'react';
import { EMOTE_COOLDOWN_MS, QUICK_EMOTES, type QuickEmoteId } from './emotes';

interface Props {
  /** Sends one of the predefined phrases through the room server. */
  onSend: (id: QuickEmoteId) => void;
  muted: boolean;
  onToggleMute: () => void;
}

export function EmotePicker({ onSend, muted, onToggleMute }: Props) {
  const pickerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [readyAt, setReadyAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (readyAt <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [readyAt]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      if (document.activeElement instanceof HTMLElement && pickerRef.current?.contains(document.activeElement)) document.activeElement.blur();
    };
    const onPointerDown = (event: PointerEvent) => { if (!pickerRef.current?.contains(event.target as Node)) close(); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); window.removeEventListener('keydown', onKeyDown); };
  }, [open]);

  const onCooldown = now < readyAt;
  const cooldownPct = onCooldown ? Math.max(0, Math.min(1, (readyAt - now) / EMOTE_COOLDOWN_MS)) : 0;

  const pick = (id: QuickEmoteId) => {
    if (onCooldown) return;
    onSend(id);
    setReadyAt(Date.now() + EMOTE_COOLDOWN_MS);
    setNow(Date.now());
    setOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  return (
    <div className="emote-picker" ref={pickerRef}>
      <button
        type="button"
        className="emote-trigger"
        onClick={event => { if (open) event.currentTarget.blur(); setOpen(!open); }}
        aria-expanded={open}
        aria-label="빠른 메시지"
      >
        💬
        {onCooldown && <span className="emote-cooldown-ring" style={{ ['--pct' as string]: cooldownPct }} />}
      </button>
      <button type="button" className={`emote-mute ${muted ? 'muted' : ''}`} onClick={() => {onToggleMute(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur();}} aria-pressed={muted}>
        {muted ? '알림 끔' : '알림 켬'}
      </button>
      {open && (
        <div className="emote-menu" role="menu">
          {QUICK_EMOTES.map((e) => (
            <button key={e.id} role="menuitem" onClick={() => pick(e.id)} disabled={onCooldown}>
              {e.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
