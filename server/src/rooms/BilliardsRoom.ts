import type { WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import type { PublicAccount, StoredMatch } from '../accounts/store';
import { BilliardsEngine } from '../game/engine';
import { PHYSICS_DT } from '../game/constants';
import { rollClothTear } from '../game/clothTear';
import type { GameMode } from '../game/types';
import type { ClientMessage, ServerMessage } from './protocol';
import { buildSnapshot, type LobbyPlayer } from './snapshot';

const TICK_MS = 1000 / 30;
const MAX_SUBSTEPS_PER_TICK = 50;
export const TURN_SECOND_OPTIONS = [30, 40, 60, 90, 120, 180] as const;

interface Conn {
  sessionId: string;
  ws: WebSocket;
}

export class BilliardsRoom {
  roomId: string;
  private conns: Conn[] = [];
  private capacity = 2;
  private mode: GameMode = 'fourball';
  private backPenalty = false;
  private turnSeconds = 40;
  private deadlineAt: number | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private hostSessionId: string | null = null;
  private lobbyPlayers: LobbyPlayer[] = [];
  private sessionIds: string[] | null = null;
  private engine: BilliardsEngine | null = null;
  private phase: 'lobby' | 'playing' | 'finished' = 'lobby';
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private physicsAccumulator = 0;
  private lastPhysicsTick = 0;
  private rematchReady = new Set<string>();
  private processedShots = new Set<string>();
  private matchId: string | null = null;
  private recordedMatchId: string | null = null;
  private recordQueue: StoredMatch[] = [];
  private recordRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private emoteTimes = new Map<string, number>();
  private emoteSerial = 0;
  private random: () => number;
  private disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  onEmpty: (() => void) | null = null;
  onMatchFinished: ((match: StoredMatch) => void) | null = null;

  constructor(roomId: string, random: () => number = Math.random, private disconnectGraceMs = 15000) {
    this.roomId = roomId;
    this.random = random;
  }

  get playerCount(): number {
    return this.lobbyPlayers.length;
  }

  get hasConnections(): boolean { return this.conns.length > 0; }

  setInitialBackPenalty(enabled: boolean): void { if (!this.lobbyPlayers.length) this.backPenalty = enabled; }
  setInitialTurnSeconds(seconds: number | undefined): void {
    if (!this.lobbyPlayers.length && TURN_SECOND_OPTIONS.some(option => option === seconds)) this.turnSeconds = seconds!;
  }

  private clearDeadline(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.deadlineAt = null;
  }

  private startDeadline(): void {
    this.clearDeadline();
    if (this.phase !== 'playing' || !this.engine?.canShoot()) return;
    this.deadlineAt = Date.now() + this.turnSeconds * 1000;
    this.turnTimer = setTimeout(() => this.expireTurn(), this.turnSeconds * 1000);
    this.turnTimer.unref();
  }

  private expireTurn(): void {
    if (this.deadlineAt === null || Date.now() < this.deadlineAt || this.phase !== 'playing') return;
    this.clearDeadline();
    if (!this.engine?.timeoutTurn()) return;
    this.startDeadline();
    this.broadcastSnapshot();
  }

  hasConnection(sessionId: string, ws: WebSocket): boolean {
    return this.conns.some(conn => conn.sessionId === sessionId && conn.ws === ws);
  }

  resume(sessionId: string, ws: WebSocket, account: PublicAccount | null = null): boolean {
    const player = this.lobbyPlayers.find(p => p.sessionId === sessionId);
    if (!player) return false;
    if (player.accountId && player.accountId !== account?.id) return false;
    const replaced = this.conns.filter(conn => conn.sessionId === sessionId);
    this.conns = this.conns.filter(conn => conn.sessionId !== sessionId);
    this.conns.push({sessionId, ws});
    for (const old of replaced) if (old.ws !== ws) old.ws.close?.(4000, 'replaced');
    player.connected = true;
    if (!this.hostSessionId) this.hostSessionId = sessionId;
    const timer = this.disconnectTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    this.disconnectTimers.delete(sessionId);
    this.broadcastSnapshot();
    return true;
  }

  canJoin(): boolean {
    return this.phase === 'lobby' && this.lobbyPlayers.length < this.capacity;
  }

  hasAccount(accountId: string): boolean {
    return this.lobbyPlayers.some(player => player.accountId === accountId);
  }

  join(sessionId: string, ws: WebSocket, name: string, account: PublicAccount | null = null): void {
    const guestName = name.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 16);
    this.lobbyPlayers.forEach(p => { p.ready = false; });
    this.conns.push({ sessionId, ws });
    if (this.lobbyPlayers.length === 0) this.hostSessionId = sessionId;
    this.lobbyPlayers.push({
      sessionId,
      name: account?.nickname ?? (guestName || `Player${this.lobbyPlayers.length + 1}`),
      accountId: account?.id,
      avatarId: account?.avatarId,
      ready: false,
      connected: true,
      targetScoreDraft: 15,
      finishCushionMinDraft: 1,
    });
    this.broadcastSnapshot();
  }

  leave(sessionId: string, ws?: WebSocket): void {
    if (ws && this.conns.some(conn => conn.sessionId === sessionId && conn.ws !== ws)) return;
    this.conns = this.conns.filter((c) => c.sessionId !== sessionId);
    const p = this.lobbyPlayers.find((p) => p.sessionId === sessionId);
    if (p) p.connected = false;
    this.rematchReady.delete(sessionId);
    if (this.hostSessionId === sessionId) this.hostSessionId = this.lobbyPlayers.find(player => player.connected)?.sessionId ?? null;

    if (this.phase === 'lobby') {
      this.lobbyPlayers.forEach(p => { p.ready = false; });
      this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.sessionId !== sessionId);
      if (this.hostSessionId === sessionId) this.hostSessionId = this.lobbyPlayers[0]?.sessionId ?? null;
    } else if (this.phase === 'playing') {
      const timer = setTimeout(() => {
        if (this.lobbyPlayers.find(player => player.sessionId === sessionId)?.connected) return;
        if (this.phase !== 'playing' || !this.engine) return;
        const activeConnected = this.sessionIds?.some((id, i) => !this.engine!.players[i].forfeited && this.lobbyPlayers.find(player => player.sessionId === id)?.connected);
        if (!activeConnected) {
          this.stopSimLoop(); this.clearDeadline(); this.phase = 'lobby'; this.engine = null; this.sessionIds = null; this.matchId = null;
          this.lobbyPlayers = []; this.hostSessionId = null; this.rematchReady.clear(); this.processedShots.clear();
          for (const pending of this.disconnectTimers.values()) clearTimeout(pending);
          this.disconnectTimers.clear();
          return; // An abandoned match has no winner and no account record.
        }
        const index = this.sessionIds?.indexOf(sessionId) ?? -1;
        const previousTurn = this.engine.turnIndex;
        if (this.engine && index >= 0) this.engine.forfeitPlayer(index, 'quit');
        if (!this.engine?.moving) this.stopSimLoop();
        this.finalizeResult();
        if (this.phase === 'playing' && !this.engine?.moving && (this.deadlineAt === null || this.engine.turnIndex !== previousTurn)) this.startDeadline();
        this.broadcastSnapshot();
      }, this.disconnectGraceMs);
      timer.unref();
      this.disconnectTimers.set(sessionId, timer);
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
        if (msg.turnSeconds !== undefined && !TURN_SECOND_OPTIONS.some(option => option === msg.turnSeconds)) return;
        this.capacity = capacity;
        this.lobbyPlayers.forEach(p => { p.ready = false; });
        this.mode = msg.mode;
        this.backPenalty = msg.mode === 'fourball' && msg.backPenalty === true;
        if (msg.turnSeconds !== undefined) this.turnSeconds = msg.turnSeconds;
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
        if (this.deadlineAt === null) return;
        if (Date.now() >= this.deadlineAt) { this.expireTurn(); return; }
        if (!msg.input || ![msg.input.angleRad,msg.input.power,msg.input.spinTop,msg.input.spinSide].every(Number.isFinite)) return;
        if (msg.input.power < .05 || msg.input.power > 1 || Math.abs(msg.input.spinTop) > 1 || Math.abs(msg.input.spinSide) > 1 || (msg.input.mode !== undefined && !['normal','masse'].includes(msg.input.mode))) return;
        if (typeof msg.shotId !== 'string' || !msg.shotId || msg.shotId.length > 80) return;
        const id = `${sessionId}:${msg.shotId}`;
        if (this.processedShots.has(id)) return;
        this.processedShots.add(id);
        this.clearDeadline();
        const tear = rollClothTear(msg.input, this.random);
        const ok = this.engine.shoot(msg.input, tear);
        if (ok && this.engine.moving) this.startSimLoop();
        this.finalizeResult();
        if (this.phase === 'playing' && !this.engine.moving) this.startDeadline();
        this.broadcastSnapshot();
        return;
      }
      case 'emote': {
        if (!this.lobbyPlayers.some(p => p.sessionId === sessionId && p.connected)) return;
        if (!['good-shot','fluke','no-way','eventually','hard-game','respect','first-time'].includes(msg.emoteId)) return;
        const now = Date.now();
        if (now - (this.emoteTimes.get(sessionId) ?? 0) < 4000) return;
        this.emoteTimes.set(sessionId, now);
        const raw = JSON.stringify({type:'emote', sessionId, emoteId:msg.emoteId, serial:++this.emoteSerial});
        for (const c of this.conns) if (c.ws.readyState === c.ws.OPEN) c.ws.send(raw);
        return;
      }
      case 'rematchReady': {
        if (this.phase !== 'finished' || !this.sessionIds?.includes(sessionId)) return;
        if (msg.ready) this.rematchReady.add(sessionId); else this.rematchReady.delete(sessionId);
        if (this.sessionIds.every(id => this.rematchReady.has(id))) this.startMatch();
        else this.broadcastSnapshot();
        return;
      }
      case 'returnLobby': {
        if (this.phase !== 'finished' || sessionId !== this.hostSessionId) return;
        this.stopSimLoop(); this.clearDeadline(); this.phase = 'lobby'; this.engine = null; this.sessionIds = null; this.matchId = null;
        this.rematchReady.clear(); this.processedShots.clear();
        this.lobbyPlayers = this.lobbyPlayers.filter(player => player.connected);
        this.lobbyPlayers.forEach(p => p.ready = false);
        this.broadcastSnapshot();
        return;
      }
      case 'restart': {
        // Legacy clients must not restart a multiplayer result unilaterally.
        return;
      }
    }
  }

  private startMatch(): void {
    if (this.lobbyPlayers.length !== this.capacity) return;
    this.sessionIds = this.lobbyPlayers.map(p => p.sessionId);
    this.matchId = randomUUID();
    this.recordedMatchId = null;
    this.rematchReady.clear(); this.processedShots.clear();
    const p0 = this.lobbyPlayers[0];
    const p1 = this.lobbyPlayers[1];
    this.engine = new BilliardsEngine(
      this.mode,
      { name: p0.name, targetScore: p0.targetScoreDraft, finishCushionMin: p0.finishCushionMinDraft },
      { name: p1.name, targetScore: p1.targetScoreDraft, finishCushionMin: p1.finishCushionMinDraft },
      this.lobbyPlayers.slice(2).map(p => ({ name: p.name, targetScore: p.targetScoreDraft, finishCushionMin: p.finishCushionMinDraft })),
      this.backPenalty,
    );
    this.phase = 'playing';
    this.clearDeadline();
    if (this.engine.moving) this.startSimLoop();
    else this.startDeadline();
    this.broadcastSnapshot();
  }

  private startSimLoop(): void {
    this.stopSimLoop();
    this.physicsAccumulator = 0;
    this.lastPhysicsTick = performance.now();
    this.simTimer = setInterval(() => {
      if (!this.engine) return;
      const now = performance.now();
      this.physicsAccumulator = Math.min(0.25, this.physicsAccumulator + (now - this.lastPhysicsTick) / 1000);
      this.lastPhysicsTick = now;
      let steps = 0;
      while (this.physicsAccumulator + 1e-12 >= PHYSICS_DT && steps < MAX_SUBSTEPS_PER_TICK) {
        this.engine.step(PHYSICS_DT);
        this.physicsAccumulator -= PHYSICS_DT;
        steps += 1;
      }
      this.broadcastSnapshot();
      if (!this.engine.moving) {
        this.stopSimLoop();
        this.finalizeResult();
        if (this.phase === 'playing') this.startDeadline();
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

  private finalizeResult(): void {
    if (!this.engine?.result || !this.matchId || this.recordedMatchId === this.matchId) return;
    this.phase = 'finished';
    this.clearDeadline();
    this.engine.moving = false;
    this.stopSimLoop();
    const result = this.engine.result;
    const participants: StoredMatch['participants'] = this.engine.players.map((player, i) => ({
      accountId: this.lobbyPlayers[i]?.accountId ?? null,
      nickname: player.config.name,
      avatarId: this.lobbyPlayers[i]?.avatarId ?? null,
      targetScore: player.config.targetScore,
      finishCushionMin: player.config.finishCushionMin,
      score: player.score,
      outcome: player.forfeited ? 'forfeit' : i === result.winnerIndex ? 'win' : 'loss',
      forfeitReason: player.forfeitReason,
    }));
    // Guest-only matches have no permanent account record.
    if (participants.some(p => p.accountId)) this.recordQueue.push({id:this.matchId, playedAt:new Date().toISOString(), mode:this.mode, backPenalty:this.backPenalty, reason:result.reason, winnerAccountId:participants[result.winnerIndex]?.accountId ?? null, participants});
    this.recordedMatchId = this.matchId;
    this.flushRecords();
  }

  private flushRecords(): void {
    while (this.recordQueue.length && this.onMatchFinished) {
      try { this.onMatchFinished(this.recordQueue[0]); this.recordQueue.shift(); }
      catch {
        console.error('[damapan] match record write failed; retrying');
        if (!this.recordRetryTimer) {
          this.recordRetryTimer = setTimeout(() => { this.recordRetryTimer = null; this.flushRecords(); }, 5000);
          this.recordRetryTimer.unref();
        }
        return;
      }
    }
    if (!this.recordQueue.length && this.recordRetryTimer) {clearTimeout(this.recordRetryTimer); this.recordRetryTimer = null;}
  }

  private broadcastSnapshot(): void {
    const snap = buildSnapshot(this.roomId, this.phase, this.mode, this.hostSessionId, this.lobbyPlayers, this.sessionIds, this.engine, this.capacity, [...this.rematchReady], this.matchId, this.backPenalty, this.turnSeconds, this.deadlineAt);
    const payload: ServerMessage = { type: 'snapshot', data: snap };
    const raw = JSON.stringify(payload);
    for (const c of this.conns) {
      if (c.ws.readyState === c.ws.OPEN) c.ws.send(raw);
    }
  }
}
