import { Avatar } from '../avatars/Avatar';
import { Brand } from '../Brand';
import type { AuthUser, HeadToHeadRecord, MatchHistoryEntry } from './types';

interface Props {
  user: AuthUser;
  /** false until Codex's persistence API actually answers — never fabricate data instead. */
  connected: boolean;
  recent: MatchHistoryEntry[];
  headToHead: HeadToHeadRecord[];
  onLogout: () => void;
  onBack: () => void;
}

export function ProfileScreen({ user, connected, recent, headToHead, onLogout, onBack }: Props) {
  return (
    <div className="screen-center">
      <div className="panel profile-panel">
        <Brand />
        <div className="panel-kicker">프로필</div>
        <div className="profile-header">
          <Avatar seed={user.avatarSeed} size={56} />
          <div>
            <h1 className="profile-nickname">{user.nickname}</h1>
            <span className="profile-since">가입일 {new Date(user.createdAt).toLocaleDateString('ko-KR')}</span>
          </div>
        </div>
        <div className="panel-rule" />

        <div className="setup-section">
          <div className="config-divider">최근 전적</div>
          {!connected ? (
            <p className="setup-note identity-disconnected">전적 서버에 연결되지 않았습니다. 연결되면 여기에 표시됩니다.</p>
          ) : recent.length === 0 ? (
            <p className="setup-note">아직 기록된 경기가 없습니다.</p>
          ) : (
            <ul className="profile-match-list">
              {recent.map((m) => (
                <li key={m.id} className={`profile-match ${m.result}`}>
                  <span className="profile-match-mode">{m.mode === 'fourball' ? '4구' : '3구'}</span>
                  <span className="profile-match-opponent">vs {m.opponentNicknames.join(', ')}</span>
                  <span className="profile-match-score">
                    {m.score} : {m.opponentScore}
                  </span>
                  <span className="profile-match-result">{m.result === 'win' ? '승' : '패'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="setup-section">
          <div className="config-divider">상대별 전적</div>
          {!connected ? (
            <p className="setup-note identity-disconnected">전적 서버에 연결되지 않았습니다.</p>
          ) : headToHead.length === 0 ? (
            <p className="setup-note">아직 상대 기록이 없습니다.</p>
          ) : (
            <ul className="profile-h2h-list">
              {headToHead.map((h) => (
                <li key={h.opponentNickname}>
                  <span>{h.opponentNickname}</span>
                  <span>
                    {h.wins}승 {h.losses}패
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="setup-section">
          <button className="start-btn secondary" onClick={onLogout}>
            로그아웃
          </button>
        </div>
        <button className="back-btn-inline" onClick={onBack}>
          뒤로
        </button>
      </div>
    </div>
  );
}
