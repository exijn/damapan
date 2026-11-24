import { Brand } from './ui/Brand';
import { useEffect, useRef, useState } from 'react';
import './App.css';
import './bright.css';
import { BilliardsEngine } from './game/engine';
import type { GameMode, PlayerConfig } from './game/types';
import { useRoom } from './net/useRoom';
import { BabylonCanvas, type HudSnapshot } from './render/BabylonCanvas';
import { MultiplayerBabylonCanvas } from './render/MultiplayerBabylonCanvas';
import { Hud } from './ui/Hud';
import { OnlineLobby } from './ui/OnlineLobby';
import { SetupScreen } from './ui/SetupScreen';
import { ResultScreen } from './ui/ResultScreen';

type TopMode = 'menu' | 'local' | 'online';

export default function App() {
  const [topMode, setTopMode] = useState<TopMode>(() => new URLSearchParams(location.search).has('room') || sessionStorage.getItem('damapan-room') ? 'online' : 'menu');

  const [engine, setEngine] = useState<BilliardsEngine | null>(null);
  const [mode, setMode] = useState<GameMode>('fourball');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const configsRef = useRef<{ p0: PlayerConfig } | null>(null);

  const room = useRoom();
  const activeResult = topMode === 'local' ? engine?.result : room.snapshot?.result;
  const resultKey = activeResult ? JSON.stringify(activeResult) : '';
  const resultReason = activeResult?.reason;
  const outcomeKind = hud?.lastOutcome?.kind;
  const outcomeMessage = hud?.lastOutcome?.message;
  const outcomeMoving = hud?.moving;
  useEffect(() => {
    if (!outcomeKind || outcomeMoving) return;
    const context = new AudioContext();
    const notes = outcomeKind === 'score' || outcomeKind === 'finish-win' ? [392, 523, 659] : outcomeKind === 'foul' ? [220, 185] : outcomeKind === 'cloth-tear' ? [196, 120] : [294];
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, context.currentTime + index*.09);
      gain.gain.exponentialRampToValueAtTime(.045, context.currentTime + index*.09 + .015);
      gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + index*.09 + .14);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + index*.09);
      oscillator.stop(context.currentTime + index*.09 + .15);
    });
    const close = window.setTimeout(() => void context.close(), 800);
    return () => {window.clearTimeout(close); void context.close();};
  }, [outcomeKind, outcomeMessage, outcomeMoving]);
  useEffect(() => {
    const timer = window.setTimeout(() => setShowResult(Boolean(resultKey)), resultReason === 'cloth-tear' ? 900 : 0);
    return () => window.clearTimeout(timer);
  }, [resultKey, resultReason]);
  useEffect(() => {
    if (room.snapshot?.phase !== 'playing') return;
    const timer = window.setTimeout(() => setHelpOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [room.snapshot?.phase]);
  useEffect(() => {
    const onHelpKey = (event: KeyboardEvent) => {
      if (event.key === '?' && topMode !== 'menu' && (engine || room.snapshot?.phase === 'playing')) {
        event.preventDefault(); setHelpOpen(value => !value);
      }
      if (event.key === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', onHelpKey);
    return () => window.removeEventListener('keydown', onHelpKey);
  }, [topMode, engine, room.snapshot?.phase]);

  const closeHelp = () => {
    setHelpOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const handleStart = (m: GameMode, p0: PlayerConfig) => {
    configsRef.current = { p0 };
    setMode(m);
    setEngine(new BilliardsEngine(m, p0));
    setHelpOpen(true);
  };

  const handleRestart = () => {
    if (!configsRef.current) return;
    setEngine(new BilliardsEngine(mode, configsRef.current.p0));
    setHelpOpen(true);
  };

  if (topMode === 'menu') {
    return (
      <div className="screen-center">
        <div className="panel home-panel">
          <div className="panel-kicker">DAMAPAN BILLIARDS</div>
          <h1><Brand /></h1>
          <p className="home-intro">연습으로 감을 잡고, 친구와 한 판.</p>
          <div className="panel-rule" />
          <button className="menu-choice" onClick={() => setTopMode('local')}>
            <span className="menu-choice-title">혼자 연습</span>
            <span className="menu-choice-sub">로컬 · 4구 / 3구 자유 연습</span>
          </button>
          <button className="menu-choice" onClick={() => setTopMode('online')}>
            <span className="menu-choice-title">친구와 2~4인 대전</span>
            <span className="menu-choice-sub">온라인 · 비공개 방 초대</span>
          </button>
        </div>
      </div>
    );
  }

  if (topMode === 'local') {
    if (!engine) {
      return <SetupScreen onStart={handleStart} />;
    }
    return (
      <div className="game-root">
        <BabylonCanvas engine={engine} onHudUpdate={setHud} onRestartRequest={handleRestart} helpOpen={helpOpen} />
        <Hud snap={hud} />
        {showResult && engine.result && <ResultScreen result={engine.result} me={0} onRematch={handleRestart} onLobby={() => setEngine(null)} canReturnLobby onHome={() => {setEngine(null);setTopMode('menu');}} />}
        <button className="help-trigger" onClick={() => setHelpOpen(true)}>조작법 ?</button>
        {helpOpen && <HelpModal onClose={closeHelp} />}
        <button
          className="back-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setEngine(null);
            setTopMode('menu');
          }}
        >
          메뉴로
        </button>
      </div>
    );
  }

  // online mode
  if (!room.snapshot || room.snapshot.phase === 'lobby') {
    return (
      <OnlineLobby
        snapshot={room.snapshot}
        sessionId={room.sessionId}
        error={room.error}
        connecting={room.connecting}
        onCreate={room.createRoom}
        onJoin={room.joinRoom}
        onSetConfig={room.setConfig}
        onReady={room.setReady}
        onBack={() => {
          room.disconnect();
          setTopMode('menu');
        }}
      />
    );
  }

  return (
    <div className="game-root">
      <MultiplayerBabylonCanvas
        snapshot={room.snapshot}
        mySessionId={room.sessionId}
        onShoot={room.shoot}
        onHudUpdate={setHud}
        onRestartRequest={room.restart}
        helpOpen={helpOpen}
      />
      <Hud snap={hud} />
      {showResult && room.snapshot.result && <ResultScreen
        result={room.snapshot.result}
        me={room.snapshot.players.findIndex(player => player.sessionId === room.sessionId)}
        rematchReady={room.snapshot.players.map(player => room.snapshot!.rematchReady.includes(player.sessionId))}
        onRematch={() => room.rematchReady(!room.snapshot!.rematchReady.includes(room.sessionId ?? ''))}
        onLobby={room.returnLobby}
        canReturnLobby={room.sessionId === room.snapshot.hostSessionId}
        onHome={() => {room.disconnect();setTopMode('menu');}}
      />}
      <button className="help-trigger" onClick={() => setHelpOpen(true)}>조작법 ?</button>
      {helpOpen && <HelpModal onClose={closeHelp} />}
      <button
        className="back-btn"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          room.disconnect();
          setTopMode('menu');
        }}
      >
        나가기
      </button>
    </div>
  );
}

function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="help-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="help-dialog" role="dialog" aria-modal="true" aria-label="조작법">
        <div className="help-heading"><h2>조작법</h2><button onClick={onClose} aria-label="조작법 닫기">×</button></div>
        <div className="help-grid">
          <div><kbd>←</kbd><kbd>→</kbd><span>조준</span></div>
          <div><kbd>Shift</kbd><kbd>←</kbd><kbd>→</kbd><span>미세 조준</span></div>
          <div><kbd>↑</kbd><kbd>↓</kbd><span>파워</span></div>
          <div><kbd>W</kbd><kbd>S</kbd><kbd>A</kbd><kbd>D</kbd><span>상하·좌우 당점</span></div>
          <div><kbd>Q</kbd><kbd>E</kbd><span>큐 높이</span></div>
          <div><kbd>E</kbd><kbd>S</kbd><span>찍어치기: 높이 16°+, 하단 당점 55%+, 파워 35%+</span></div>
          <div><kbd>Space</kbd><span>샷</span></div>
          <div><kbd>C</kbd><span>탑뷰 → 수구 뒤 → 자유 시점</span></div>
          <div><kbd>H</kbd><kbd>L</kbd><span>자유 시점 회전</span></div>
          <div><kbd>I</kbd><kbd>K</kbd><span>자유 시점 높이</span></div>
          <div><kbd>U</kbd><kbd>O</kbd><kbd>J</kbd><kbd>N</kbd><span>자유 시점 중심 이동</span></div>
          <div><kbd>[</kbd><kbd>]</kbd><span>자유 시점 확대·축소</span></div>
          <div><kbd>V</kbd><span>자유 시점 복귀</span></div>
          <div><kbd>X</kbd><span>당점 초기화</span></div>
          <div><kbd>?</kbd><span>조작법 열기·닫기</span></div>
        </div>
        <button className="help-start" onClick={onClose}>경기 보기</button>
      </section>
    </div>
  );
}
