import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameMode, ShotInput } from '../game/types';
import type { ClientMessage, ServerMessage } from './protocol';
import type { RoomSnapshot } from './types';

function serverUrl(): string {
  const envUrl = (import.meta.env as Record<string, string | undefined>).VITE_SERVER_URL;
  if (envUrl) return envUrl;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const host = import.meta.env.DEV ? `${location.hostname}:2567` : location.host;
  return `${proto}://${host}/ws`;
}

export function useRoom() {
  const savedSession = useRef<{roomId:string;sessionId:string} | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [lastEmote, setLastEmote] = useState<{sessionId:string;emoteId:string;serial:number}|null>(null);
  const [emotesMuted, setEmotesMuted] = useState(() => localStorage.getItem('damapan-emotes-muted') === 'true');
  const muteRef = useRef(emotesMuted);
  useEffect(() => {muteRef.current=emotesMuted;localStorage.setItem('damapan-emotes-muted',String(emotesMuted));},[emotesMuted]);

  const ensureSocket = useCallback((onOpen: () => void) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      onOpen();
      return;
    }
    setConnecting(true);
    setError(null);
    const ws = new WebSocket(serverUrl());
    wsRef.current = ws;
    ws.onopen = () => {
      setConnecting(false);
      onOpen();
    };
    ws.onerror = () => setError('서버에 연결할 수 없습니다.');
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      setConnecting(false);
      setError('서버 연결이 끊어졌습니다. 새로고침하면 다시 참가를 시도합니다.');
    };
    ws.onmessage = (ev) => {
      const msg: ServerMessage = JSON.parse(ev.data);
      if (msg.type === 'joined') {
        setSessionId(msg.sessionId);
        savedSession.current = {roomId:msg.roomId, sessionId:msg.sessionId};
        sessionStorage.setItem('damapan-room', JSON.stringify(savedSession.current));
      } else if (msg.type === 'snapshot') {
        setSnapshot(msg.data as RoomSnapshot);
      } else if (msg.type === 'error') {
        setError(msg.message);
      } else if (msg.type === 'emote' && !muteRef.current) {
        setLastEmote({sessionId:msg.sessionId,emoteId:msg.emoteId,serial:msg.serial});
      }
    };
  }, []);

  useEffect(() => {
    let saved: {roomId:string;sessionId:string} | null = null;
    try { saved = JSON.parse(sessionStorage.getItem('damapan-room') || 'null'); } catch { /* old data */ }
    savedSession.current = saved;
    // Cleared up front, not only on success: a resume that fails (room gone,
    // server restarted) must not leave this stuck in sessionStorage, or every
    // later load in this tab keeps retrying the same dead room instead of
    // landing on the home screen. The 'joined' handler re-saves it if resume
    // actually succeeds.
    if (saved) {
      sessionStorage.removeItem('damapan-room');
      ensureSocket(() => wsRef.current?.send(JSON.stringify({type:'resume', ...saved})));
    }
  }, [ensureSocket]);

  const send = useCallback((msg: ClientMessage) => {
    wsRef.current?.send(JSON.stringify(msg));
  }, []);

  const createRoom = useCallback(
    (name: string, backPenalty = false, turnSeconds = 40) => ensureSocket(() => send({ type: 'create', name, backPenalty, turnSeconds })),
    [ensureSocket, send],
  );

  const joinRoom = useCallback(
    (roomId: string, name: string) => ensureSocket(() => send({ type: 'join', roomId, name })),
    [ensureSocket, send],
  );

  const setConfig = useCallback(
    (mode: GameMode, targetScores: number[], finishCushionMins: number[], capacity?: number, backPenalty?: boolean, turnSeconds?: number) =>
      send({ type: 'setConfig', mode, targetScores, finishCushionMins, capacity, backPenalty, turnSeconds }),
    [send],
  );

  const setReady = useCallback((ready: boolean) => send({ type: 'ready', ready }), [send]);
  const shoot = useCallback((input: ShotInput) => send({ type: 'shoot', input, shotId: crypto.randomUUID() }), [send]);
  const restart = useCallback(() => send({ type: 'restart' }), [send]);
  const rematchReady = useCallback((ready: boolean) => send({type:'rematchReady', ready}), [send]);
  const returnLobby = useCallback(() => send({type:'returnLobby'}), [send]);
  const sendEmote = useCallback((emoteId:string) => send({type:'emote',emoteId}),[send]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setSnapshot(null);
    setSessionId(null);
    setLastEmote(null);
    savedSession.current = null;
    sessionStorage.removeItem('damapan-room');
  }, []);

  return { snapshot, sessionId, error, connecting, createRoom, joinRoom, setConfig, setReady, shoot, restart, rematchReady, returnLobby, disconnect, sendEmote, lastEmote, emotesMuted, setEmotesMuted };
}
