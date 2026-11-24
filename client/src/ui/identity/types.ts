export interface AuthUser {
  id: string;
  nickname: string;
  avatarSeed: string;
  createdAt: string; // ISO date
}

export interface SignUpRequest {
  nickname: string;
  password: string;
}

export interface LoginRequest {
  nickname: string;
  password: string;
}

export interface MatchHistoryEntry {
  id: string;
  mode: 'fourball' | 'threecushion';
  opponentNicknames: string[];
  result: 'win' | 'loss' | 'forfeit';
  scoreLine: string;
  endReason: 'target-score' | 'cloth-tear' | 'quit';
  forfeitReason: 'cloth-tear' | 'quit' | null;
  playedAt: string; // ISO date
}

export interface HeadToHeadRecord {
  accountId: string;
  opponentNickname: string;
  wins: number;
  losses: number;
}
