import cors from 'cors';
import express from 'express';
import http from 'http';
import { AccountStore } from './accounts/store';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomManager } from './rooms/RoomManager';
import { PracticeSessions, PracticeRequestError } from './practice/PracticeSessions';
import type { ClientMessage, ServerMessage } from './rooms/protocol';

const PORT = Number(process.env.PORT) || 2567;
const accounts = new AccountStore();
const practiceSessions = new PracticeSessions();
const COOKIE_NAME = 'damapan_session';
const tokenFromCookie = (cookie: string | undefined): string | null => cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1) ?? null;
const sameOrigin = (origin: string | undefined, host: string | undefined): boolean => {
  if (!origin || !host) return true;
  try {
    const source = new URL(origin);
    const target = host.split(':')[0].toLowerCase();
    if (source.hostname.toLowerCase() === target) return true;
    return source.protocol === 'http:' && ['localhost','127.0.0.1'].includes(source.hostname.toLowerCase()) && ['localhost','127.0.0.1'].includes(target);
  } catch { return false; }
};
const sessionCookie = (token: string, secure: boolean) => `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 24 * 60 * 60}${secure ? '; Secure' : ''}`;

const app = express();
app.set('trust proxy', 'loopback');
app.use(cors({origin: (origin, done) => done(null, !origin || /^https?:\/\/localhost(:\d+)?$/.test(origin)), credentials: true}));
app.use(express.json({limit:'8kb'}));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!sameOrigin(req.headers.origin, req.headers.host)) { res.status(403).json({error:'origin denied'}); return; }
  next();
});
app.get('/health', (_req, res) => res.json({ ok: true }));
const authAttempts = new Map<string, {count:number; until:number}>();
function limitAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = req.ip ?? 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(key);
  const current = !entry || entry.until < now ? {count:0, until:now + 60_000} : entry;
  current.count++;
  authAttempts.set(key, current);
  if (authAttempts.size > 4096) {
    for (const [ip, attempt] of authAttempts) if (attempt.until < now) authAttempts.delete(ip);
    if (authAttempts.size > 4096) authAttempts.delete(authAttempts.keys().next().value!);
  }
  if (current.count > 12) {res.status(429).json({error:'잠시 후 다시 시도해 주세요.'}); return;}
  next();
}
app.post('/api/auth/signup', limitAuth, (req, res) => {
  try {
    const account = accounts.signup(req.body?.username, req.body?.password, req.body?.nickname);
    const token = accounts.createSession(account.id);
    res.setHeader('Set-Cookie', sessionCookie(token, req.secure || req.headers['x-forwarded-proto'] === 'https'));
    res.status(201).json({account});
  } catch (error) { res.status(400).json({error:(error as Error).message}); }
});
app.post('/api/auth/login', limitAuth, (req, res) => {
  const account = accounts.login(req.body?.username ?? req.body?.nickname, req.body?.password);
  if (!account) {res.status(401).json({error:'닉네임 또는 비밀번호를 확인해 주세요.'}); return;}
  const token = accounts.createSession(account.id);
  res.setHeader('Set-Cookie', sessionCookie(token, req.secure || req.headers['x-forwarded-proto'] === 'https'));
  res.json({account});
});
app.post('/api/auth/logout', (req, res) => {
  accounts.revoke(tokenFromCookie(req.headers.cookie));
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ok:true});
});
app.get('/api/auth/me', (req, res) => res.json({account:accounts.accountForToken(tokenFromCookie(req.headers.cookie))}));
app.patch('/api/auth/me', (req, res) => {
  const account = accounts.accountForToken(tokenFromCookie(req.headers.cookie));
  if (!account) {res.status(401).json({error:'login required'}); return;}
  const updated = accounts.updateNickname(account.id, req.body?.nickname);
  if (!updated) {res.status(400).json({error:'닉네임은 중복 없이 2~16자여야 합니다.'}); return;}
  res.json({account:updated});
});
app.get('/api/records', (req, res) => {
  const account = accounts.accountForToken(tokenFromCookie(req.headers.cookie));
  if (!account) {res.status(401).json({error:'login required'}); return;}
  res.json(accounts.records(account.id));
});

app.post('/api/practice/session', (_req, res) => {
  try { res.status(201).json({sessionId:practiceSessions.start()}); }
  catch (error) { res.status(error instanceof PracticeRequestError ? error.status : 500).json({error:(error as Error).message}); }
});
app.post('/api/practice/shot', (req, res) => {
  try { res.json(practiceSessions.shoot(req.body?.sessionId, req.body?.shotId, req.body?.input)); }
  catch (error) { res.status(error instanceof PracticeRequestError ? error.status : 500).json({error:(error as Error).message}); }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
const roomManager = new RoomManager(match => accounts.saveMatch(match));

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws, req) => {
  ws.on('error', () => { /* The close event releases the room seat. */ });
  if (!sameOrigin(req.headers.origin, req.headers.host)) {ws.close(1008, 'origin denied'); return;}
  const account = accounts.accountForToken(tokenFromCookie(req.headers.cookie));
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
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {send(ws, {type:'error', message:'invalid message'}); return;}

    if (msg.type === 'create') {
      if (joinedRoomId) {send(ws, {type:'error', message:'이미 방에 참가 중입니다.'}); return;}
      if (typeof msg.name !== 'string') {send(ws, {type:'error', message:'invalid name'}); return;}
      const room = roomManager.createRoom();
      room.setInitialBackPenalty(msg.backPenalty === true);
      room.setInitialTurnSeconds(msg.turnSeconds);
      joinedRoomId = room.roomId;
      room.join(sessionId, ws, msg.name, account);
      send(ws, { type: 'joined', roomId: room.roomId, sessionId });
      return;
    }

    if (msg.type === 'join') {
      if (joinedRoomId) {send(ws, {type:'error', message:'이미 방에 참가 중입니다.'}); return;}
      if (typeof msg.roomId !== 'string' || typeof msg.name !== 'string') {send(ws, {type:'error', message:'invalid room'}); return;}
      const room = roomManager.getRoom(msg.roomId);
      if (!room) {
        send(ws, { type: 'error', message: '방을 찾을 수 없습니다.' });
        return;
      }
      if (!room.canJoin()) {
        send(ws, { type: 'error', message: '방이 가득 찼거나 이미 시작되었습니다.' });
        return;
      }
      if (account && room.hasAccount(account.id)) {send(ws, {type:'error', message:'이미 이 계정으로 참가한 방입니다.'}); return;}
      joinedRoomId = room.roomId;
      room.join(sessionId, ws, msg.name, account);
      send(ws, { type: 'joined', roomId: room.roomId, sessionId });
      return;
    }

    if (msg.type === 'resume') {
      if (joinedRoomId) {send(ws, {type:'error', message:'이미 방에 참가 중입니다.'}); return;}
      if (typeof msg.roomId !== 'string' || typeof msg.sessionId !== 'string') {send(ws, {type:'error', message:'invalid resume'}); return;}
      const room = roomManager.getRoom(msg.roomId);
      if (!room?.resume(msg.sessionId, ws, account)) { send(ws, {type:'error', message:'이전 방을 복구할 수 없습니다.'}); return; }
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
    if (!room?.hasConnection(sessionId, ws)) return;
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
