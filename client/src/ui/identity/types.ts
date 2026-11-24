/**
 * Explicit interface this UI expects from Codex's auth/persistence layer.
 * Nothing here is wired to a real backend yet — see /tmp/damapan-ui-handoff.md.
 * These types exist so the presentational screens (SignUpScreen, LoginScreen,
 * ProfileScreen) have a stable, typed contract to build against and so Codex
 * knows exactly what request/response shapes the UI is ready to call.
 */

export interface AuthUser {
  id: string;
  nickname: string;
  avatarSeed: string; // any stable string (e.g. user id) — see Avatar.tsx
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

/** What the client needs back after signup/login. */
export interface AuthResponse {
  user: AuthUser;
  token: string;
}

export interface MatchHistoryEntry {
  id: string;
  mode: 'fourball' | 'threecushion';
  opponentNicknames: string[];
  result: 'win' | 'loss';
  score: number;
  opponentScore: number;
  endReason: 'target-score' | 'cloth-tear' | 'quit';
  playedAt: string; // ISO date
}

export interface HeadToHeadRecord {
  opponentNickname: string;
  wins: number;
  losses: number;
}

/**
 * Async callbacks the screens invoke. Codex should implement these against
 * real endpoints/websocket messages; until then pass stub functions that
 * reject, and keep the "disconnected" UI state (see ProfileScreen) visible
 * rather than showing fabricated data.
 */
export interface IdentityApi {
  signUp: (req: SignUpRequest) => Promise<AuthResponse>;
  logIn: (req: LoginRequest) => Promise<AuthResponse>;
  fetchRecentResults: (userId: string) => Promise<MatchHistoryEntry[]>;
  fetchHeadToHead: (userId: string) => Promise<HeadToHeadRecord[]>;
}
