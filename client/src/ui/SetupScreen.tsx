import { Brand } from './Brand';
import { useState } from 'react';
import type { GameMode, PlayerConfig } from '../game/types';

export function SetupScreen({ onStart }: { onStart: (mode: GameMode, p0: PlayerConfig) => void }) {
  const [mode, setMode] = useState<GameMode>('fourball');
  const [p0Target, setP0Target] = useState(15);

  const [p0Cushion, setP0Cushion] = useState(1);


  const start = () => {
    onStart(
      mode,
      { name: '나', targetScore: p0Target, finishCushionMin: p0Cushion },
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
            <div className="setup-label">{mode === 'fourball' ? '내 다마' : '내 목표 점수'}</div>
            <input type="number" min={1} max={50} value={p0Target} onChange={(e) => setP0Target(Number(e.target.value))} />
          </div>

        </div>

        {mode === 'fourball' && (
          <div className="setup-section setup-grid-2">
            <div>
              <div className="setup-label">내 마무리 쿠션</div>
              <input type="number" min={0} max={3} value={p0Cushion} onChange={(e) => setP0Cushion(Number(e.target.value))} />
            </div>

          </div>
        )}

        <p className="setup-note">
          {mode === 'fourball' ? '시작 시 대각선 양쪽의 수구·빨간 공 두 쌍이 굴러와 공을 깹니다.' : '시작 배치를 정한 뒤 세 공으로 연습합니다.'} 시작 연출은 득점·파울에 포함되지 않습니다.
        </p>

        <button className="start-btn" onClick={start}>
          게임 시작
        </button>
      </div>
    </div>
  );
}
