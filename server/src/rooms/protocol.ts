import type { GameMode, ShotInput } from '../game/types';

export type ClientMessage =
  | { type: 'create'; name: string; backPenalty?: boolean; turnSeconds?: number }
  | { type: 'join'; roomId: string; name: string }
  | { type: 'resume'; roomId: string; sessionId: string }
  | { type: 'setConfig'; mode: GameMode; targetScores: number[]; finishCushionMins: number[]; capacity?: number; backPenalty?: boolean; turnSeconds?: number }
  | { type: 'ready'; ready: boolean }
  | { type: 'shoot'; input: ShotInput; shotId?: string }
  | { type: 'rematchReady'; ready: boolean }
  | { type: 'returnLobby' }
  | { type: 'emote'; emoteId: string }
  | { type: 'restart' };

export type ServerMessage =
  | { type: 'joined'; roomId: string; sessionId: string }
  | { type: 'snapshot'; data: unknown }
  | { type: 'emote'; sessionId: string; emoteId: string; serial: number }
  | { type: 'error'; message: string };
