import { Brand } from './ui/Brand';
import { useRef, useState } from 'react';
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

type TopMode = 'menu' | 'local' | 'online';

export default function App() {
  const [topMode, setTopMode] = useState<TopMode>(() => new URLSearchParams(location.search).has('room') ? 'online' : 'menu');

  const [engine, setEngine] = useState<BilliardsEngine | null>(null);
  const [mode, setMode] = useState<GameMode>('fourball');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const configsRef = useRef<{ p0: PlayerConfig } | null>(null);

  const room = useRoom();

  const handleStart = (m: GameMode, p0: PlayerConfig) => {
    configsRef.current = { p0 };
    setMode(m);
    setEngine(new BilliardsEngine(m, p0));
  };

  const handleRestart = () => {
    if (!configsRef.current) return;
    setEngine(new BilliardsEngine(mode, configsRef.current.p0));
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
        <BabylonCanvas engine={engine} onHudUpdate={setHud} onRestartRequest={handleRestart} />
        <Hud snap={hud} />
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
      />
      <Hud snap={hud} />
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
