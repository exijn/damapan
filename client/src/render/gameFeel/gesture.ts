/** Web Audio must only ever start/resume after a real user gesture. Shared by
 * every audio module (SFX + music) so there is exactly one pointerdown/keydown
 * listener pair and one source of truth for "has the browser allowed audio
 * yet", rather than each module tracking it separately. */
let gestureSeen = false;
const waiters: (() => void)[] = [];

if (typeof window !== 'undefined') {
  const onGesture = () => {
    gestureSeen = true;
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
    while (waiters.length) waiters.shift()!();
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
}

export function hasUserGesture(): boolean {
  return gestureSeen;
}

/** Runs `fn` once, immediately if a gesture already happened, otherwise as
 * soon as the first one is observed. */
export function onUserGesture(fn: () => void): void {
  if (gestureSeen) fn();
  else waiters.push(fn);
}
