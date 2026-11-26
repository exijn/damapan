export type GameMode = 'fourball' | 'threecushion';

export interface PlayerConfig {
  name: string;
  /** 다마 (target score) */
  targetScore: number;
  /** 4구 전용: 다마 소진 후 마무리 샷에 필요한 최소 쿠션 수 (0~3) */
  finishCushionMin: number;
}

export interface PlayerRuntime {
  config: PlayerConfig;
  score: number;
  everScored: boolean;
  cueBallId: string;
  /** 4구 전용: 다마에 도달해 마무리 국면에 들어갔는지 */
  reachedTarget: boolean;
  won: boolean;
  forfeited: boolean;
  forfeitReason: 'cloth-tear' | 'quit' | null;
}

export interface ShotInput {
  angleRad: number;
  power: number; // 0..1
  spinTop: number; // -1..1 (draw .. follow)
  spinSide: number; // -1..1 (left .. right english)
  mode?: 'normal' | 'masse';
}

export type ShotOutcome =
  | { kind: 'score'; message: string }
  | { kind: 'finish-win'; message: string }
  | { kind: 'foul'; message: string; scoreDelta?: number }
  | { kind: 'miss'; message: string }
  | { kind: 'cloth-tear'; message: string };

export type EndReason = 'target-score' | 'cloth-tear' | 'quit';
export interface MatchResult {
  reason: EndReason;
  winnerIndex: number;
  forfeitedIndexes: number[];
  forfeitReasons: Array<'cloth-tear' | 'quit' | null>;
  scores: number[];
  names: string[];
}

export interface PracticeResult {
  reason: 'cloth-tear';
  score: number;
  cueBallId: string;
  name: string;
}
