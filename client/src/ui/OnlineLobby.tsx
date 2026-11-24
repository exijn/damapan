import { Brand } from './Brand';
import { useEffect, useState } from 'react';
import type { GameMode } from '../game/types';
import type { RoomSnapshot } from '../net/types';

interface Props {
  snapshot: RoomSnapshot | null;
  sessionId: string | null;
  error: string | null;
  connecting: boolean;
  onCreate: (name: string) => void;
  onJoin: (roomId: string, name: string) => void;
  onSetConfig: (mode: GameMode, targetScores: [number, number], finishCushionMins: [number, number]) => void;
  onReady: (ready: boolean) => void;
  onBack: () => void;
}

export function OnlineLobby({ snapshot, sessionId, error, connecting, onCreate, onJoin, onSetConfig, onReady, onBack }: Props) {
  const [name, setName] = useState('');
  const initialRoomId = new URLSearchParams(location.search).get('room') ?? '';
  const [roomIdInput, setRoomIdInput] = useState(initialRoomId);
  const [copied, setCopied] = useState(false);

  // not yet in a room: show create/join form
  if (!snapshot) {
    return (
      <div className="screen-center">
        <div className="panel">
          <Brand />
          <div className="panel-kicker">온라인 대전</div>
          <h1>1대1 대전 참가</h1>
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
            <button className="start-btn" disabled={connecting || !name.trim()} onClick={() => onCreate(name.trim())}>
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

          <div className="room-code-plate">
            <div>
              <div className="code-label">방 코드</div>
              <div className="code">{snapshot.roomId}</div>
            </div>
          </div>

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
            <div className="setup-label">참가자</div>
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
            {snapshot.lobbyPlayers.length < 2 && <p className="setup-note">상대방을 기다리는 중... 초대 링크를 보내주세요.</p>}
          </div>

          {isHost && (
            <HostConfig
              targetScores={[snapshot.lobbyPlayers[0]?.targetScoreDraft ?? 15, snapshot.lobbyPlayers[1]?.targetScoreDraft ?? 15]}
              finishCushionMins={[snapshot.lobbyPlayers[0]?.finishCushionMinDraft ?? 1, snapshot.lobbyPlayers[1]?.finishCushionMinDraft ?? 1]}
              mode={snapshot.mode}
              onSetConfig={onSetConfig}
            />
          )}

          <div className="setup-section" style={{ marginTop: 22 }}>
            <button className="start-btn" onClick={() => onReady(!me?.ready)}>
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

function HostConfig({
  mode,
  targetScores,
  finishCushionMins,
  onSetConfig,
}: {
  mode: GameMode;
  targetScores: [number, number];
  finishCushionMins: [number, number];
  onSetConfig: (mode: GameMode, targetScores: [number, number], finishCushionMins: [number, number]) => void;
}) {
  const [localMode, setLocalMode] = useState(mode);
  const [t0, setT0] = useState(targetScores[0]);
  const [t1, setT1] = useState(targetScores[1]);
  const [c0, setC0] = useState(finishCushionMins[0]);
  const [c1, setC1] = useState(finishCushionMins[1]);

  useEffect(() => {
    onSetConfig(localMode, [t0, t1], [c0, c1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localMode, t0, t1, c0, c1]);

  return (
    <>
      <div className="config-divider">매치 설정 (방장)</div>

      <div className="setup-section">
        <div className="setup-label">모드</div>
        <div className="setup-choices">
          <button className={localMode === 'fourball' ? 'active' : ''} onClick={() => setLocalMode('fourball')}>
            4구
          </button>
          <button className={localMode === 'threecushion' ? 'active' : ''} onClick={() => setLocalMode('threecushion')}>
            3구
          </button>
        </div>
      </div>

      <div className="setup-section setup-grid-2">
        <div>
          <div className="setup-label">P1 다마</div>
          <input type="number" min={1} max={50} value={t0} onChange={(e) => setT0(Number(e.target.value))} />
        </div>
        <div>
          <div className="setup-label">P2 다마</div>
          <input type="number" min={1} max={50} value={t1} onChange={(e) => setT1(Number(e.target.value))} />
        </div>
      </div>

      {localMode === 'fourball' && (
        <div className="setup-section setup-grid-2">
          <div>
            <div className="setup-label">P1 마무리 쿠션</div>
            <input type="number" min={0} max={3} value={c0} onChange={(e) => setC0(Number(e.target.value))} />
          </div>
          <div>
            <div className="setup-label">P2 마무리 쿠션</div>
            <input type="number" min={0} max={3} value={c1} onChange={(e) => setC1(Number(e.target.value))} />
          </div>
        </div>
      )}
    </>
  );
}
