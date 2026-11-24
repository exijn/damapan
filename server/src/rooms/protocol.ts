import type { GameMode, ShotInput } from '../game/types';

export type ClientMessage =
  | { type: 'create'; name: string }
  | { type: 'join'; roomId: string; name: string }
  | { type: 'setConfig'; mode: GameMode; targetScores: number[]; finishCushionMins: number[]; capacity?: number }
  | { type: 'ready'; ready: boolean }
  | { type: 'shoot'; input: ShotInput }
  | { type: 'restart' };

export type ServerMessage =
  | { type: 'joined'; roomId: string; sessionId: string }
  | { type: 'snapshot'; data: unknown }
  | { type: 'error'; message: string };
