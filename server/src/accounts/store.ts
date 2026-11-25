import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { EndReason, GameMode } from '../game/types';

export const AVATARS = [
  'ball-white', 'ball-yellow', 'ball-red', 'cue-fox',
  'ball-blue', 'ball-green', 'ball-purple', 'cue-otter', 'cue-owl', 'cue-wolf',
] as const;
export type PublicAccount = { id: string; username: string; nickname: string; avatarId: string; createdAt: string };
type Account = PublicAccount & { passwordSalt: string; passwordHash: string };
type Session = { accountId: string; expiresAt: number };
export type StoredMatch = {
  id: string; playedAt: string; mode: GameMode; backPenalty?: boolean; reason: EndReason; winnerAccountId: string | null;
  participants: { accountId: string | null; nickname: string; avatarId: string | null; targetScore: number; finishCushionMin: number; score: number; outcome: 'win' | 'loss' | 'forfeit'; forfeitReason: 'cloth-tear' | 'quit' | null; }[];
};
type Data = { accounts: Account[]; sessions: Record<string, Session>; matches: StoredMatch[] };

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const publicAccount = ({id, username, nickname, avatarId, createdAt}: Account): PublicAccount => ({id, username, nickname, avatarId, createdAt});

export class AccountStore {
  private data: Data;
  constructor(private file = join(process.env.DAMAPAN_DATA_DIR || join(process.cwd(), 'data'), 'accounts.json')) {
    try { this.data = JSON.parse(readFileSync(file, 'utf8')) as Data; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.data = {accounts: [], sessions: {}, matches: []};
    }
    if (!Array.isArray(this.data.accounts) || !Array.isArray(this.data.matches) || !this.data.sessions) throw new Error('Invalid account data');
  }

  private save(): void {
    mkdirSync(dirname(this.file), {recursive: true, mode: 0o700});
    const temp = `${this.file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, JSON.stringify(this.data), {mode: 0o600});
      renameSync(temp, this.file);
    } catch (error) {
      try { unlinkSync(temp); } catch { /* The write may have failed before creating it. */ }
      throw error;
    }
  }

  signup(username: unknown, password: unknown, nickname: unknown): PublicAccount {
    if (username !== undefined && (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(username))) throw new Error('아이디는 영문, 숫자, _로 3~24자여야 합니다.');
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) throw new Error('비밀번호는 10~128자여야 합니다.');
    const display = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : username;
    if (typeof display !== 'string' || display.length < 2 || display.length > 16 || /[\u0000-\u001f\u007f]/.test(display)) throw new Error('닉네임은 제어 문자 없이 2~16자여야 합니다.');
    const handle = typeof username === 'string' ? username : `u_${randomBytes(8).toString('hex')}`;
    if (this.data.accounts.some(a => a.username.toLowerCase() === handle.toLowerCase() || a.nickname.toLowerCase() === display.toLowerCase() || a.nickname.toLowerCase() === handle.toLowerCase() || a.username.toLowerCase() === display.toLowerCase())) throw new Error('이미 사용 중인 아이디 또는 닉네임입니다.');
    const salt = randomBytes(16).toString('hex');
    const account: Account = {id: randomUUID(), username:handle, nickname: display, avatarId: AVATARS[Math.floor(Math.random() * AVATARS.length)], createdAt:new Date().toISOString(), passwordSalt: salt, passwordHash: scryptSync(password, salt, 64).toString('hex')};
    this.data.accounts.push(account);
    try { this.save(); }
    catch (error) { this.data.accounts.pop(); throw error; }
    return publicAccount(account);
  }

  login(username: unknown, password: unknown): PublicAccount | null {
    if (typeof username !== 'string' || typeof password !== 'string' || username.length > 24 || password.length > 128) return null;
    const account = this.data.accounts.find(a => a.username.toLowerCase() === username.toLowerCase() || a.nickname.toLowerCase() === username.toLowerCase());
    if (!account) return null;
    const candidate = scryptSync(password, account.passwordSalt, 64);
    if (!timingSafeEqual(candidate, Buffer.from(account.passwordHash, 'hex'))) return null;
    return publicAccount(account);
  }

  updateNickname(accountId: string, nickname: unknown): PublicAccount | null {
    if (typeof nickname !== 'string' || nickname.trim().length < 2 || nickname.trim().length > 16 || /[\u0000-\u001f\u007f]/.test(nickname)) return null;
    const account = this.data.accounts.find(a => a.id === accountId);
    if (!account) return null;
    if (this.data.accounts.some(a => a.id !== accountId && (a.nickname.toLowerCase() === nickname.trim().toLowerCase() || a.username.toLowerCase() === nickname.trim().toLowerCase()))) return null;
    const previous = account.nickname;
    account.nickname = nickname.trim();
    try { this.save(); }
    catch (error) { account.nickname = previous; throw error; }
    return publicAccount(account);
  }

  createSession(accountId: string): string {
    const token = randomBytes(32).toString('base64url');
    for (const [key, session] of Object.entries(this.data.sessions)) if (session.expiresAt <= Date.now()) delete this.data.sessions[key];
    const key = hashToken(token);
    this.data.sessions[key] = {accountId, expiresAt: Date.now() + 30 * 24 * 60 * 60_000};
    try { this.save(); }
    catch (error) { delete this.data.sessions[key]; throw error; }
    return token;
  }

  accountForToken(token: string | null): PublicAccount | null {
    if (!token) return null;
    const session = this.data.sessions[hashToken(token)];
    if (!session || session.expiresAt <= Date.now()) return null;
    const account = this.data.accounts.find(a => a.id === session.accountId);
    return account ? publicAccount(account) : null;
  }

  revoke(token: string | null): void {
    if (!token) return;
    const key = hashToken(token);
    const previous = this.data.sessions[key];
    delete this.data.sessions[key];
    try { this.save(); }
    catch (error) { if (previous) this.data.sessions[key] = previous; throw error; }
  }

  saveMatch(match: StoredMatch): boolean {
    if (this.data.matches.some(m => m.id === match.id)) return false;
    this.data.matches.push(match);
    try { this.save(); }
    catch (error) { this.data.matches.pop(); throw error; }
    return true;
  }

  records(accountId: string) {
    const matches = this.data.matches.filter(m => m.participants.some(p => p.accountId === accountId));
    const tally = (list: StoredMatch[]) => ({played: list.length, wins: list.filter(m => m.winnerAccountId === accountId).length, losses: list.filter(m => m.winnerAccountId !== accountId).length, forfeits: list.filter(m => m.participants.some(p => p.accountId === accountId && p.outcome === 'forfeit')).length});
    const opponents: Record<string, ReturnType<typeof tally> & {nickname:string;avatarId:string|null}> = {};
    for (const match of matches) for (const opponent of match.participants) {
      if (!opponent.accountId || opponent.accountId === accountId) continue;
      const current = this.data.accounts.find(a => a.id === opponent.accountId);
      opponents[opponent.accountId] = {
        ...tally(matches.filter(m => m.participants.some(p => p.accountId === opponent.accountId))),
        nickname: current?.nickname ?? opponent.nickname,
        avatarId: current?.avatarId ?? opponent.avatarId,
      };
    }
    return {overall: tally(matches), modes: {fourball: tally(matches.filter(m => m.mode === 'fourball')), threecushion: tally(matches.filter(m => m.mode === 'threecushion'))}, recent: matches.slice(-20).reverse(), opponents};
  }
}
