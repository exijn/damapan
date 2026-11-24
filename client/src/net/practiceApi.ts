import type { ShotInput } from '../game/types';

async function json<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/practice/${path}`, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: {'Content-Type':'application/json'}, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : `연습 서버 오류 (${response.status})`);
  return data as T;
}

export const practiceApi = {
  start: async () => (await json<{sessionId:string}>('session', {})).sessionId,
  /** Retrying a lost response with the same shot ID cannot trigger another draw. */
  roll: async (sessionId: string, shotId: string, input: ShotInput) =>
    (await json<{tear:boolean}>('shot', {sessionId, shotId, input})).tear,
};
