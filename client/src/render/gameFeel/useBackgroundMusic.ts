import { useCallback, useEffect, useState } from 'react';
import { BackgroundMusic } from './music';
import { onUserGesture } from './gesture';
import { loadGameFeelSettings, saveGameFeelSettings } from './settings';

/** One shared loop/AudioContext for the whole tab session, same pattern as
 * useGameFeelAudio's sharedAudio -- there is only ever one music voice. */
const sharedMusic = new BackgroundMusic();

export interface BackgroundMusicApi {
  musicMuted: boolean;
  musicVolume: number;
  setMusicMuted: (muted: boolean) => void;
  setMusicVolume: (volume: number) => void;
}

/** Plays the ambient loop while `shouldPlay` is true (callers decide this per
 * screen -- menu/setup/lobby yes, an in-progress match/results/cutscene/
 * account screens no) and pauses it otherwise. Starting is gated on a real
 * user gesture regardless of `shouldPlay`, per browser autoplay policy. */
export function useBackgroundMusic(shouldPlay: boolean): BackgroundMusicApi {
  const [musicMuted, setMusicMutedState] = useState(() => loadGameFeelSettings().musicMuted);
  const [musicVolume, setMusicVolumeState] = useState(() => loadGameFeelSettings().musicVolume);

  useEffect(() => {
    sharedMusic.setMuted(musicMuted);
    sharedMusic.setVolume(musicVolume);
    saveGameFeelSettings({ ...loadGameFeelSettings(), musicMuted, musicVolume });
  }, [musicMuted, musicVolume]);

  useEffect(() => {
    if (!shouldPlay) { sharedMusic.stop(); return; }
    onUserGesture(() => sharedMusic.play());
    return () => sharedMusic.stop();
  }, [shouldPlay]);

  const setMusicMuted = useCallback((value: boolean) => setMusicMutedState(value), []);
  const setMusicVolume = useCallback((value: number) => setMusicVolumeState(Math.max(0, Math.min(1, value))), []);

  return { musicMuted, musicVolume, setMusicMuted, setMusicVolume };
}
