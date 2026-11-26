export type GameFeelIntensity = 'off' | 'normal' | 'fancy';

export interface GameFeelSettings {
  intensity: GameFeelIntensity;
  screenShake: boolean;
  /** Sound effects (cue strike/impacts/score/foul/cloth-tear) muted entirely. */
  muted: boolean;
  /** Sound effects master volume, 0..1. Ignored while `muted`. */
  volume: number;
  /** Background music muted entirely -- independent of the SFX `muted` flag. */
  musicMuted: boolean;
  /** Background music volume, 0..1. Ignored while `musicMuted`. Defaults low --
   * this is meant to sit under the SFX, not compete with it. */
  musicVolume: number;
}

const STORAGE_KEY = 'damapan-game-feel';

const DEFAULTS: GameFeelSettings = { intensity: 'normal', screenShake: true, muted: false, volume: 0.6, musicMuted: false, musicVolume: 0.2 };

export function loadGameFeelSettings(): GameFeelSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    const intensity: GameFeelIntensity = ['off', 'normal', 'fancy'].includes(parsed.intensity) ? parsed.intensity : DEFAULTS.intensity;
    const screenShake = typeof parsed.screenShake === 'boolean' ? parsed.screenShake : DEFAULTS.screenShake;
    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULTS.muted;
    const volume = typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? Math.max(0, Math.min(1, parsed.volume)) : DEFAULTS.volume;
    const musicMuted = typeof parsed.musicMuted === 'boolean' ? parsed.musicMuted : DEFAULTS.musicMuted;
    const musicVolume = typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume) ? Math.max(0, Math.min(1, parsed.musicVolume)) : DEFAULTS.musicVolume;
    return { intensity, screenShake, muted, volume, musicMuted, musicVolume };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveGameFeelSettings(settings: GameFeelSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export const INTENSITY_LABELS: Record<GameFeelIntensity, string> = {
  off: '끔',
  normal: '보통',
  fancy: '화려',
};
