import type { WebSocket } from 'ws';
import { BilliardsEngine } from '../game/engine';
import type { GameMode } from '../game/types';
import type { ClientMessage, ServerMessage } from './protocol';
import { buildSnapshot, type LobbyPlayer } from './snapshot';

const TICK_MS = 1000 / 30;
const PHYSICS_SUBSTEP = 1 / 240;
const MAX_SUBSTEPS_PER_TICK = 16;

interface Conn {
  sessionId: string;
  ws: WebSocket;
}

export class BilliardsRoom {
  roomId: string;
  private conns: Conn[] = [];
  private capacity = 2;
  private mode: GameMode = 'fourball';
  private hostSessionId: string | null = null;
  private lobbyPlayers: LobbyPlayer[] = [];
  private sessionIds: string[] | null = null;
  private engine: BilliardsEngine | null = null;
  private phase: 'lobby' | 'playing' | 'finished' = 'lobby';
  private simTimer: ReturnType<typeof setInterval> | null = null;
  onEmpty: (() => void) | null = null;

  constructor(roomId: string) {
    this.roomId = roomId;
  }

  get playerCount(): number {
    return this.lobbyPlayers.length;
  }

  canJoin(): boolean {
    return this.phase === 'lobby' && this.lobbyPlayers.length < this.capacity;
  }

  join(sessionId: string, ws: WebSocket, name: string): void {
    this.lobbyPlayers.forEach(p => { p.ready = false; });
    this.conns.push({ sessionId, ws });
    if (this.lobbyPlayers.length === 0) this.hostSessionId = sessionId;
    this.lobbyPlayers.push({
      sessionId,
      name: name.slice(0, 16) || `Player${this.lobbyPlayers.length + 1}`,
      ready: false,
      connected: true,
      targetScoreDraft: 15,
      finishCushionMinDraft: 1,
    });
    this.broadcastSnapshot();
  }

  leave(sessionId: string): void {
    this.conns = this.conns.filter((c) => c.sessionId !== sessionId);
    const p = this.lobbyPlayers.find((p) => p.sessionId === sessionId);
    if (p) p.connected = false;

    if (this.phase === 'lobby') {
      this.lobbyPlayers.forEach(p => { p.ready = false; });
      this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.sessionId !== sessionId);
      if (this.hostSessionId === sessionId) this.hostSessionId = this.lobbyPlayers[0]?.sessionId ?? null;
    } else if (this.phase === 'playing') {
      this.phase = 'finished';
      if (this.engine) this.engine.lastOutcome = { kind: 'miss', message: '상대방이 연결을 종료했습니다.' };
      this.stopSimLoop();
    }

    this.broadcastSnapshot();
    if (this.conns.length === 0) this.onEmpty?.();
  }

  handleMessage(sessionId: string, msg: ClientMessage): void {
    switch (msg.type) {
      case 'setConfig': {
        if (sessionId !== this.hostSessionId || this.phase !== 'lobby') return;
        if (!['fourball', 'threecushion'].includes(msg.mode)) return;
        const capacity = msg.capacity ?? this.capacity;
        if (![2,3,4].includes(capacity) || capacity < this.lobbyPlayers.length) return;
        if (!Array.isArray(msg.targetScores) || !Array.isArray(msg.finishCushionMins)) return;
        if (this.lobbyPlayers.some((_,i) => !Number.isInteger(msg.targetScores[i]) || msg.targetScores[i] < 1 || msg.targetScores[i] > 50 || !Number.isInteger(msg.finishCushionMins[i]) || msg.finishCushionMins[i] < 0 || msg.finishCushionMins[i] > 3)) return;
        this.capacity = capacity;
        this.lobbyPlayers.forEach(p => { p.ready = false; });
        this.mode = msg.mode;
        this.lobbyPlayers.forEach((p, i) => {
          p.targetScoreDraft = msg.targetScores[i] ?? p.targetScoreDraft;
          p.finishCushionMinDraft = msg.finishCushionMins[i] ?? p.finishCushionMinDraft;
        });
        this.broadcastSnapshot();
        return;
      }
      case 'ready': {
        const p = this.lobbyPlayers.find((p) => p.sessionId === sessionId);
        if (!p || this.phase !== 'lobby') return;
        p.ready = Boolean(msg.ready);
        this.broadcastSnapshot();
        if (this.lobbyPlayers.length === this.capacity && this.lobbyPlayers.every((p) => p.ready)) {
          this.startMatch();
        }
        return;
      }
      case 'shoot': {
        if (this.phase !== 'playing' || !this.engine || !this.sessionIds) return;
        const shooterSessionId = this.sessionIds[this.engine.turnIndex];
        if (sessionId !== shooterSessionId) return;
        if (!this.engine.canShoot()) return;
        const ok = this.engine.shoot(msg.input);
        if (ok) this.startSimLoop();
        this.broadcastSnapshot();
        return;
      }
      case 'restart': {
        if (sessionId !== this.hostSessionId) return;
        if (this.phase !== 'finished' && this.phase !== 'playing') return;
        this.startMatch();
        return;
      }
    }
  }

  private startMatch(): void {
    if (this.lobbyPlayers.length !== this.capacity) return;
    this.sessionIds = this.lobbyPlayers.map(p => p.sessionId);
    const p0 = this.lobbyPlayers[0];
    const p1 = this.lobbyPlayers[1];
    this.engine = new BilliardsEngine(
      this.mode,
      { name: p0.name, targetScore: p0.targetScoreDraft, finishCushionMin: p0.finishCushionMinDraft },
      { name: p1.name, targetScore: p1.targetScoreDraft, finishCushionMin: p1.finishCushionMinDraft },
      this.lobbyPlayers.slice(2).map(p => ({ name: p.name, targetScore: p.targetScoreDraft, finishCushionMin: p.finishCushionMinDraft })),
    );
    this.phase = 'playing';
    if (this.engine.moving) this.startSimLoop();
    this.broadcastSnapshot();
  }

  private startSimLoop(): void {
    this.stopSimLoop();
    this.simTimer = setInterval(() => {
      if (!this.engine) return;
      let remaining = TICK_MS / 1000;
      let steps = 0;
      while (remaining > 0 && steps < MAX_SUBSTEPS_PER_TICK) {
        this.engine.step(PHYSICS_SUBSTEP);
        remaining -= PHYSICS_SUBSTEP;
        steps += 1;
      }
      this.broadcastSnapshot();
      if (!this.engine.moving) {
        this.stopSimLoop();
        if (this.engine.winnerIndex !== null) this.phase = 'finished';
        this.broadcastSnapshot();
      }
    }, TICK_MS);
  }

  private stopSimLoop(): void {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  private broadcastSnapshot(): void {
    const snap = buildSnapshot(this.roomId, this.phase, this.mode, this.hostSessionId, this.lobbyPlayers, this.sessionIds, this.engine, this.capacity);
    const payload: ServerMessage = { type: 'snapshot', data: snap };
    const raw = JSON.stringify(payload);
    for (const c of this.conns) {
      if (c.ws.readyState === c.ws.OPEN) c.ws.send(raw);
    }
  }
}
