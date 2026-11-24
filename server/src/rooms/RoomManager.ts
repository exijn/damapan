import { randomUUID } from 'crypto';
import { BilliardsRoom } from './BilliardsRoom';
import type { StoredMatch } from '../accounts/store';

const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I ambiguity

function generateRoomId(): string {
  let id = '';
  for (let i = 0; i < 6; i++) id += ROOM_ID_CHARS[Math.floor(Math.random() * ROOM_ID_CHARS.length)];
  return id;
}

export class RoomManager {
  private rooms = new Map<string, BilliardsRoom>();
  constructor(private onMatchFinished?: (match: StoredMatch) => void) {}

  createRoom(): BilliardsRoom {
    let id = generateRoomId();
    while (this.rooms.has(id)) id = generateRoomId();
    const room = new BilliardsRoom(id);
    room.onMatchFinished = this.onMatchFinished ?? null;
    room.onEmpty = () => { const timer = setTimeout(() => { if (!room.hasConnections) this.rooms.delete(id); }, 10 * 60_000); timer.unref(); };
    this.rooms.set(id, room);
    return room;
  }

  getRoom(roomId: string): BilliardsRoom | undefined {
    if (typeof roomId !== 'string') return undefined;
    return this.rooms.get(roomId.toUpperCase());
  }

  generateSessionId(): string {
    return randomUUID();
  }
}
