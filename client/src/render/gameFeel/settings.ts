export type GameFeelIntensity = 'off' | 'normal' | 'fancy';

export interface GameFeelSettings {
  intensity: GameFeelIntensity;
  screenShake: boolean;
}

const STORAGE_KEY = 'damapan-game-feel';

const DEFAULTS: GameFeelSettings = { intensity: 'normal', screenShake: true };

export function loadGameFeelSettings(): GameFeelSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    const intensity: GameFeelIntensity = ['off', 'normal', 'fancy'].includes(parsed.intensity) ? parsed.intensity : DEFAULTS.intensity;
    const screenShake = typeof parsed.screenShake === 'boolean' ? parsed.screenShake : DEFAULTS.screenShake;
    return { intensity, screenShake };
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
