import { Brand } from './Brand';
import { useState } from 'react';
import type { GameMode } from '../game/types';
import type { RoomSnapshot } from '../net/types';

interface Props {
  snapshot: RoomSnapshot | null;
  sessionId: string | null;
  error: string | null;
  connecting: boolean;
  onCreate: (name: string, backPenalty?: boolean, turnSeconds?: number) => void;
  onJoin: (roomId: string, name: string) => void;
  onSetConfig: (mode: GameMode, targetScores: number[], finishCushionMins: number[], capacity?: number, backPenalty?: boolean, turnSeconds?: number) => void;
  onReady: (ready: boolean) => void;
  onBack: () => void;
}

export function OnlineLobby({ snapshot, sessionId, error, connecting, onCreate, onJoin, onSetConfig, onReady, onBack }: Props) {
  const [name, setName] = useState('');
  const initialRoomId = new URLSearchParams(location.search).get('room') ?? '';
  const [roomIdInput, setRoomIdInput] = useState(initialRoomId);
  const [copied, setCopied] = useState(false);
  const [backPenalty, setBackPenalty] = useState(false);
  const [turnSeconds, setTurnSeconds] = useState(60);

  // not yet in a room: show create/join form
  if (!snapshot) {
    return (
      <div className="screen-center">
        <div className="panel">
          <Brand />
          <div className="panel-kicker">온라인 대전</div>
          <h1>친구 대전 참가</h1>
          <div className="panel-rule" />

          <div className="setup-section">
            <div className="setup-label">닉네임</div>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="닉네임 입력" />
          </div>

          {error && (
            <p className="setup-note" style={{ color: 'var(--danger)', borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
              {error}
            </p>
          )}

          <div className="setup-section">
            <label>차례 제한 시간 <select value={turnSeconds} onChange={e => setTurnSeconds(Number(e.target.value))}>
              {[30,40,60,90,120,180].map(n => <option key={n} value={n}>{n < 60 ? `${n}초` : `${Math.floor(n/60)}분${n % 60 ? ' 30초' : ''}`}</option>)}
            </select></label>
            <label className="room-option"><input type="checkbox" checked={backPenalty} onChange={e => setBackPenalty(e.target.checked)} /> 뒷빵</label>
            <p className="setup-note">4구에서 첫 유효 득점 전 상대 수구를 맞히는 빡마다 자기 점수가 1점 줄어듭니다.</p>
            <button className="start-btn" disabled={connecting || !name.trim()} onClick={() => onCreate(name.trim(), backPenalty, turnSeconds)}>
              {connecting ? '연결 중...' : '새 방 만들기 (비공개)'}
            </button>
          </div>

          <div className="config-divider">또는</div>

          <div className="setup-section">
            <div className="setup-label">초대 코드로 참가</div>
            <input
              type="text"
              value={roomIdInput}
              onChange={(e) => setRoomIdInput(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="예: AB12CD"
            />
            <button
              className="start-btn secondary"
              style={{ marginTop: 8 }}
              disabled={connecting || !name.trim() || !roomIdInput.trim()}
              onClick={() => onJoin(roomIdInput.trim(), name.trim())}
            >
              참가하기
            </button>
          </div>

          <button className="back-btn-inline" onClick={onBack}>
            뒤로
          </button>
        </div>
      </div>
    );
  }

  // in lobby: show room code, players, ready toggles, host config
  if (snapshot.phase === 'lobby') {
    const me = snapshot.lobbyPlayers.find((p) => p.sessionId === sessionId);
    const isHost = snapshot.hostSessionId === sessionId;
    const inviteUrl = `${location.origin}${location.pathname}?room=${snapshot.roomId}`;

    return (
      <div className="screen-center">
        <div className="panel">
          <Brand />
          <div className="panel-kicker">대기실</div>
          <h1>초대를 기다리는 중</h1>
          <div className="panel-rule" />
          {error && <p className="setup-note" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}

          <div className="room-code-plate">
            <div>
              <div className="code-label">방 코드</div>
              <div className="code">{snapshot.roomId}</div>
            </div>
          </div>
          <p className="setup-note">차례 제한 {snapshot.turnSeconds}초 · 시간이 끝나면 공과 점수는 그대로 두고 다음 사람 차례입니다.</p>

          <div className="setup-section">
            <button
              className="invite-btn"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(inviteUrl)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => {});
              }}
            >
              <span>
                초대 링크 복사
                <br />
                <span className="invite-url">{inviteUrl}</span>
              </span>
              {copied && <span className="invite-copied">복사됨!</span>}
            </button>
          </div>

          <div className="setup-section">
            <div className="setup-label">참가자 {snapshot.lobbyPlayers.length}/{snapshot.capacity}</div>
            <p className="setup-note">경기 시작 시 순서를 무작위로 정합니다. 흰 공과 노란 공은 사람과 관계없이 차례가 넘어갈 때마다 바뀝니다. 점수는 개인별로 계산합니다.</p>
            <div className="player-row-list">
              {snapshot.lobbyPlayers.map((p) => (
                <div key={p.sessionId} className={`player-row ${p.ready ? 'ready' : ''}`}>
                  <span className="dot" />
                  <span className="name">{p.name}<span className="player-conditions">다마 {p.targetScoreDraft} · {snapshot.mode === 'threecushion' ? '3쿠션' : `마무리 쿠션 ${p.finishCushionMinDraft}`}</span></span>
                  {p.sessionId === snapshot.hostSessionId && <span className="host-tag">방장</span>}
                  <span className="status">{p.ready ? '준비 완료' : '대기 중'}</span>
                </div>
              ))}
            </div>
            {snapshot.lobbyPlayers.length < snapshot.capacity && <p className="setup-note">상대방을 기다리는 중... 초대 링크를 보내주세요.</p>}
          </div>

          {isHost && (
            <HostConfig snapshot={snapshot} onSetConfig={onSetConfig} />
          )}
          {snapshot.mode === 'fourball' && !isHost && <p className="setup-note">뒷빵 {snapshot.backPenalty ? '켜짐' : '꺼짐'} · 첫 득점 전 빡마다 -1점</p>}

          <div className="setup-section" style={{ marginTop: 22 }}>
            <button className="start-btn" disabled={Boolean(error) || connecting || !me} onClick={() => onReady(!me?.ready)}>
              {me?.ready ? '준비 취소' : '준비 완료'}
            </button>
          </div>

          <button className="back-btn-inline" onClick={onBack}>
            나가기
          </button>
        </div>
      </div>
    );
  }

  return null;
}

function HostConfig({ snapshot, onSetConfig }: { snapshot: RoomSnapshot; onSetConfig: Props['onSetConfig'] }) {
  const targets = snapshot.lobbyPlayers.map(p => p.targetScoreDraft);
  const cushions = snapshot.lobbyPlayers.map(p => p.finishCushionMinDraft);
  return <div className="setup-section">
    <div className="config-divider">방장 설정 · 변경하면 준비가 해제됩니다</div>
    <label>차례 제한 시간 <select value={snapshot.turnSeconds} onChange={e => onSetConfig(snapshot.mode, targets, cushions, snapshot.capacity, snapshot.backPenalty, Number(e.target.value))}>
      {[30,40,60,90,120,180].map(n => <option key={n} value={n}>{n < 60 ? `${n}초` : `${Math.floor(n/60)}분${n % 60 ? ' 30초' : ''}`}</option>)}
    </select></label>
    <label>정원 <select value={snapshot.capacity} onChange={e => onSetConfig(snapshot.mode, targets, cushions, Number(e.target.value), snapshot.backPenalty)}>
      {[2,3,4].map(n => <option key={n} value={n} disabled={n < snapshot.lobbyPlayers.length}>{n}명</option>)}
    </select></label>
    <div className="setup-choices">{(['fourball','threecushion'] as const).map(mode => <button key={mode} className={snapshot.mode === mode ? 'active' : ''} onClick={() => onSetConfig(mode, targets, cushions, snapshot.capacity, snapshot.backPenalty)}>{mode === 'fourball' ? '4구' : '3구'}</button>)}</div>
    {snapshot.mode === 'fourball' && <label className="room-option"><input type="checkbox" checked={snapshot.backPenalty} onChange={e => onSetConfig(snapshot.mode, targets, cushions, snapshot.capacity, e.target.checked)} /> 뒷빵 <small>첫 득점 전 빡마다 -1점</small></label>}
    {snapshot.lobbyPlayers.map((p,i) => <div className="setup-grid-2" key={p.sessionId}>
      <label>{p.name} 목표 점수<input type="number" min="1" max="50" value={targets[i]} onChange={e => { const next = [...targets]; next[i] = Number(e.target.value); onSetConfig(snapshot.mode,next,cushions,snapshot.capacity,snapshot.backPenalty); }} /></label>
      {snapshot.mode === 'fourball' && <label>{p.name} 마무리 쿠션<input type="number" min="0" max="3" value={cushions[i]} onChange={e => { const next = [...cushions]; next[i] = Number(e.target.value); onSetConfig(snapshot.mode,targets,next,snapshot.capacity,snapshot.backPenalty); }} /></label>}
    </div>)}
  </div>;
}
