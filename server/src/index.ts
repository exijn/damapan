import cors from 'cors';
import express from 'express';
import http from 'http';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomManager } from './rooms/RoomManager';
import type { ClientMessage, ServerMessage } from './rooms/protocol';

const PORT = Number(process.env.PORT) || 2567;

const app = express();
app.use(cors());
app.get('/health', (_req, res) => res.json({ ok: true }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const roomManager = new RoomManager();

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws) => {
  let sessionId = roomManager.generateSessionId();
  let joinedRoomId: string | null = null;

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: 'error', message: 'invalid json' });
      return;
    }

    if (msg.type === 'create') {
      const room = roomManager.createRoom();
      joinedRoomId = room.roomId;
      room.join(sessionId, ws, msg.name);
      send(ws, { type: 'joined', roomId: room.roomId, sessionId });
      return;
    }

    if (msg.type === 'join') {
      const room = roomManager.getRoom(msg.roomId);
      if (!room) {
        send(ws, { type: 'error', message: '방을 찾을 수 없습니다.' });
        return;
      }
      if (!room.canJoin()) {
        send(ws, { type: 'error', message: '방이 가득 찼거나 이미 시작되었습니다.' });
        return;
      }
      joinedRoomId = room.roomId;
      room.join(sessionId, ws, msg.name);
      send(ws, { type: 'joined', roomId: room.roomId, sessionId });
      return;
    }

    if (msg.type === 'resume') {
      const room = roomManager.getRoom(msg.roomId);
      if (!room?.resume(msg.sessionId, ws)) { send(ws, {type:'error', message:'이전 방을 복구할 수 없습니다.'}); return; }
      joinedRoomId = room.roomId;
      sessionId = msg.sessionId;
      send(ws, {type:'joined', roomId:room.roomId, sessionId});
      return;
    }

    if (!joinedRoomId) {
      send(ws, { type: 'error', message: '방에 먼저 참가하세요.' });
      return;
    }
    const room = roomManager.getRoom(joinedRoomId);
    if (!room) return;
    room.handleMessage(sessionId, msg);
  });

  ws.on('close', () => {
    if (!joinedRoomId) return;
    const room = roomManager.getRoom(joinedRoomId);
    room?.leave(sessionId, ws);
  });
});

server.listen(PORT, () => {
  console.log(`[damapan] server listening on http://0.0.0.0:${PORT} (ws path: /ws)`);
});
