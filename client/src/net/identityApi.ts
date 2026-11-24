import type { GameMode } from '../game/types';

export interface Account {
  id: string;
  username: string;
  nickname: string;
  avatarId: string;
  createdAt: string;
}
export interface StoredMatch {
  id: string;
  playedAt: string;
  mode: GameMode;
  backPenalty?: boolean;
  reason: 'target-score' | 'cloth-tear' | 'quit';
  winnerAccountId: string | null;
  participants: {accountId:string|null;nickname:string;avatarId:string|null;targetScore:number;finishCushionMin:number;score:number;outcome:'win'|'loss'|'forfeit';forfeitReason:'cloth-tear'|'quit'|null}[];
}
export interface RecordTally { played:number; wins:number; losses:number; forfeits:number }
export interface Records {
  overall: RecordTally;
  modes: Record<GameMode, RecordTally>;
  recent: StoredMatch[];
  opponents: Record<string, RecordTally & {nickname:string;avatarId:string|null}>;
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : {'Content-Type':'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : `요청에 실패했습니다 (${response.status})`);
  return data as T;
}

export const identityApi = {
  me: async () => (await request<{account:Account|null}>('/auth/me')).account,
  signUp: async (nickname:string,password:string) => (await request<{account:Account}>('/auth/signup','POST',{nickname,password})).account,
  logIn: async (nickname:string,password:string) => (await request<{account:Account}>('/auth/login','POST',{nickname,password})).account,
  logOut: async () => { await request<{ok:boolean}>('/auth/logout','POST'); },
  changeNickname: async (nickname:string) => (await request<{account:Account}>('/auth/me','PATCH',{nickname})).account,
  records: async () => request<Records>('/records'),
};
