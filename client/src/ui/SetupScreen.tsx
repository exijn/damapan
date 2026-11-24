import { Brand } from './Brand';
import { useState } from 'react';
import type { GameMode, PlayerConfig } from '../game/types';

export function SetupScreen({ onStart }: { onStart: (mode: GameMode, p0: PlayerConfig, p1: PlayerConfig) => void }) {
  const [mode, setMode] = useState<GameMode>('fourball');
  const [p0Target, setP0Target] = useState(15);
  const [p1Target, setP1Target] = useState(15);
  const [p0Cushion, setP0Cushion] = useState(1);
  const [p1Cushion, setP1Cushion] = useState(1);

  const start = () => {
    onStart(
      mode,
      { name: 'P1', targetScore: p0Target, finishCushionMin: p0Cushion },
      { name: 'P2', targetScore: p1Target, finishCushionMin: p1Cushion },
    );
  };

  return (
    <div className="screen-center">
      <div className="panel">
        <Brand />
        <div className="panel-kicker">로컬 연습</div>
        <h1>경기 설정</h1>
        <div className="panel-rule" />

        <div className="setup-section">
          <div className="setup-label">모드</div>
          <div className="setup-choices">
            <button className={mode === 'fourball' ? 'active' : ''} onClick={() => setMode('fourball')}>
              4구
            </button>
            <button className={mode === 'threecushion' ? 'active' : ''} onClick={() => setMode('threecushion')}>
              3구 (쓰리쿠션)
            </button>
          </div>
        </div>

        <div className="setup-section setup-grid-2">
          <div>
            <div className="setup-label">P1 다마</div>
            <input type="number" min={1} max={50} value={p0Target} onChange={(e) => setP0Target(Number(e.target.value))} />
          </div>
          <div>
            <div className="setup-label">P2 다마</div>
            <input type="number" min={1} max={50} value={p1Target} onChange={(e) => setP1Target(Number(e.target.value))} />
          </div>
        </div>

        {mode === 'fourball' && (
          <div className="setup-section setup-grid-2">
            <div>
              <div className="setup-label">P1 마무리 쿠션</div>
              <input type="number" min={0} max={3} value={p0Cushion} onChange={(e) => setP0Cushion(Number(e.target.value))} />
            </div>
            <div>
              <div className="setup-label">P2 마무리 쿠션</div>
              <input type="number" min={0} max={3} value={p1Cushion} onChange={(e) => setP1Cushion(Number(e.target.value))} />
            </div>
          </div>
        )}

        <p className="setup-note">
          시작 시 두 수구가 대각선 양쪽에서 굴러와 충돌 후 멈춘 위치가 경기 시작 배치로 사용됩니다. (득점/파울 미포함)
        </p>

        <button className="start-btn" onClick={start}>
          게임 시작
        </button>
      </div>
    </div>
  );
}
