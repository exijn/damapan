import { Avatar } from '../avatars/Avatar';
import { useState } from 'react';
import { Brand } from '../Brand';
import type { AuthUser, HeadToHeadRecord, MatchHistoryEntry } from './types';
import type { RecordTally } from '../../net/identityApi';

interface Props {
  user: AuthUser;
  connected: boolean;
  overall: RecordTally | null;
  modes: {fourball:RecordTally;threecushion:RecordTally} | null;
  recent: MatchHistoryEntry[];
  headToHead: HeadToHeadRecord[];
  onLogout: () => void;
  onChangeNickname: (nickname:string) => Promise<void>;
  onBack: () => void;
}

export function ProfileScreen({ user, connected, overall, modes, recent, headToHead, onLogout, onChangeNickname, onBack }: Props) {
  const [nickname, setNickname] = useState(user.nickname);
  const [nameError, setNameError] = useState<string|null>(null);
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
        <div className="profile-name-edit"><input aria-label="닉네임 변경" value={nickname} onChange={e => setNickname(e.target.value)} maxLength={16} /><button onClick={() => void onChangeNickname(nickname.trim()).then(() => setNameError(null)).catch(error => setNameError((error as Error).message))} disabled={nickname.trim().length < 2 || nickname.trim() === user.nickname}>닉네임 저장</button></div>
        {nameError && <p className="setup-note">{nameError}</p>}

        {connected && overall && modes && <div className="profile-summary">
          <span>전체 <strong>{overall.wins}승 {overall.losses}패</strong> · 몰수패 {overall.forfeits}</span>
          <span>4구 <strong>{modes.fourball.wins}승 {modes.fourball.losses}패</strong></span>
          <span>3구 <strong>{modes.threecushion.wins}승 {modes.threecushion.losses}패</strong></span>
        </div>}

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
                  <span className="profile-match-result">{m.result === 'win' ? '승' : m.result === 'forfeit' ? (m.forfeitReason === 'cloth-tear' ? '천 파손 몰수패' : '기권') : '패'}</span>
                  <span className="profile-match-score">{m.scoreLine}</span>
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
                <li key={h.accountId}>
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
