import { useCallback, useEffect, useState } from 'react';
import type { PhysicsEvent } from '../../game/physics';
import type { ShotOutcome } from '../../game/types';
import { GameFeelAudio } from './audio';
import { loadGameFeelSettings, saveGameFeelSettings } from './settings';

/** One shared GameFeelAudio/AudioContext for the whole tab session -- mirrors
 * the "single reused context" design of GameFeelController, but this hook is
 * usable from plain React UI (App.tsx/Hud.tsx) without a Babylon Scene, so it
 * can be wired up before the 3D gameFeel integration lands. */
const sharedAudio = new GameFeelAudio();

/** Web Audio must only ever start/resume after a real user gesture. We never
 * call anything on `sharedAudio` until at least one pointerdown/keydown has
 * been observed anywhere on the page (e.g. clicking "혼자 연습", typing in a
 * form, pressing a key) -- this is page-load-safe even though `sharedAudio`
 * itself is constructed eagerly above (construction does not touch the
 * AudioContext; that only happens lazily inside `ensureContext()`). */
let gestureSeen = false;
if (typeof window !== 'undefined') {
  const onGesture = () => {
    gestureSeen = true;
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
}

// Impact-speed thresholds (m/s) below which a contact sound is skipped --
// avoids a buzz of clicks/thuds from a stream of near-stationary taps.
const BALL_HIT_MIN_SPEED = 0.12;
const CUSHION_HIT_MIN_SPEED = 0.12;

export interface GameFeelAudioApi {
  muted: boolean;
  volume: number;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  /** Feed freshly-seen physics events -- from `engine.consumeNewEvents()`
   * (local) or a room snapshot's `events` delta (online) -- plays impact
   * sounds scaled by each event's `speed`. */
  playEvents: (events: readonly PhysicsEvent[]) => void;
  /** Cue striking the cue ball; `power` is the 0..1 shot-power dial value. */
  playCueStrike: (power: number) => void;
  /** One-shot cue for a resolved shot outcome (score/foul/miss/cloth-tear). */
  playOutcome: (kind: ShotOutcome['kind']) => void;
}

/** Hook exposing the shared sound-effect player plus a mute/volume control
 * pair, persisted via the same `damapan-game-feel` localStorage entry the
 * (not-yet-wired) Babylon GameFeelController reads, so both ends agree. */
export function useGameFeelAudio(): GameFeelAudioApi {
  const [muted, setMutedState] = useState(() => loadGameFeelSettings().muted);
  const [volume, setVolumeState] = useState(() => loadGameFeelSettings().volume);

  useEffect(() => {
    sharedAudio.setMuted(muted);
    sharedAudio.setVolume(volume);
    saveGameFeelSettings({ ...loadGameFeelSettings(), muted, volume });
  }, [muted, volume]);

  const setMuted = useCallback((value: boolean) => setMutedState(value), []);
  const setVolume = useCallback((value: number) => setVolumeState(Math.max(0, Math.min(1, value))), []);

  const playEvents = useCallback((events: readonly PhysicsEvent[]) => {
    if (!gestureSeen) return;
    for (const ev of events) {
      if (ev.type === 'ball-ball') { if (ev.speed >= BALL_HIT_MIN_SPEED) sharedAudio.ballHit(ev.speed); }
      else if (ev.speed >= CUSHION_HIT_MIN_SPEED) sharedAudio.cushionHit(ev.speed);
    }
  }, []);

  const playCueStrike = useCallback((power: number) => {
    if (!gestureSeen) return;
    sharedAudio.cueStrike(power);
  }, []);

  const playOutcome = useCallback((kind: ShotOutcome['kind']) => {
    if (!gestureSeen) return;
    if (kind === 'score' || kind === 'finish-win') sharedAudio.score(0);
    else if (kind === 'cloth-tear') sharedAudio.clothTear();
    else sharedAudio.miss();
  }, []);

  return { muted, volume, setMuted, setVolume, playEvents, playCueStrike, playOutcome };
}
