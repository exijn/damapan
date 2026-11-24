import { useCallback, useRef, useState } from 'react';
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
  const wsRef = useRef<WebSocket | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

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
    ws.onclose = () => setConnecting(false);
    ws.onmessage = (ev) => {
      const msg: ServerMessage = JSON.parse(ev.data);
      if (msg.type === 'joined') {
        setSessionId(msg.sessionId);
      } else if (msg.type === 'snapshot') {
        setSnapshot(msg.data as RoomSnapshot);
      } else if (msg.type === 'error') {
        setError(msg.message);
      }
    };
  }, []);

  const send = useCallback((msg: ClientMessage) => {
    wsRef.current?.send(JSON.stringify(msg));
  }, []);

  const createRoom = useCallback(
    (name: string) => ensureSocket(() => send({ type: 'create', name })),
    [ensureSocket, send],
  );

  const joinRoom = useCallback(
    (roomId: string, name: string) => ensureSocket(() => send({ type: 'join', roomId, name })),
    [ensureSocket, send],
  );

  const setConfig = useCallback(
    (mode: GameMode, targetScores: number[], finishCushionMins: number[], capacity?: number) =>
      send({ type: 'setConfig', mode, targetScores, finishCushionMins, capacity }),
    [send],
  );

  const setReady = useCallback((ready: boolean) => send({ type: 'ready', ready }), [send]);
  const shoot = useCallback((input: ShotInput) => send({ type: 'shoot', input }), [send]);
  const restart = useCallback(() => send({ type: 'restart' }), [send]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setSnapshot(null);
    setSessionId(null);
  }, []);

  return { snapshot, sessionId, error, connecting, createRoom, joinRoom, setConfig, setReady, shoot, restart, disconnect };
}
