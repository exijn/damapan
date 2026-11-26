import { Brand } from './ui/Brand';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import './App.css';
import './bright.css';
import './identity.css';
import './hud-layout.css';
import './redesign.css';
import { identityApi, type Account, type Records } from './net/identityApi';
import { CONTROL_MAP } from './render/gameControls';
import { SignUpScreen } from './ui/identity/SignUpScreen';
import { LoginScreen } from './ui/identity/LoginScreen';
import { ProfileScreen } from './ui/identity/ProfileScreen';
import { EmotePicker } from './ui/social/EmotePicker';
import { QUICK_EMOTES } from './ui/social/emotes';
import { BilliardsEngine } from './game/engine';
import type { GameMode, PlayerConfig } from './game/types';
import { useRoom } from './net/useRoom';
import { BabylonCanvas, type HudSnapshot } from './render/BabylonCanvas';
import { MultiplayerBabylonCanvas } from './render/MultiplayerBabylonCanvas';
import { Hud } from './ui/Hud';
import { OnlineLobby } from './ui/OnlineLobby';
import { SetupScreen } from './ui/SetupScreen';
import { ResultScreen } from './ui/ResultScreen';
import { PracticeResultScreen } from './ui/PracticeResultScreen';
import { ClothTearCutscene, CLOTH_TEAR_DURATION_MS, CLOTH_TEAR_SKIP_MS } from './ui/ClothTearCutscene';
import type { ClothTear } from './render/clothTearVisual';
import { practiceApi } from './net/practiceApi';
import type { ShotInput } from './game/types';
import { useGameFeelAudio } from './render/gameFeel/useGameFeelAudio';
import { useBackgroundMusic } from './render/gameFeel/useBackgroundMusic';

type TopMode = 'menu' | 'local' | 'online' | 'signup' | 'login' | 'profile';

// Pointer clicks on match controls should return keyboard play to the table.
// Keep keyboard-activated buttons focused so Tab/Enter users can navigate them.
const releasePointerFocus = (event: MouseEvent<HTMLElement>) => {
  if (event.detail > 0) event.currentTarget.blur();
};

export default function App() {
  const [topMode, setTopMode] = useState<TopMode>(() => new URLSearchParams(location.search).has('room') || sessionStorage.getItem('damapan-room') ? 'online' : 'menu');
  const [account, setAccount] = useState<Account | null>(null);
  const [records, setRecords] = useState<Records | null>(null);
  const [identityPending, setIdentityPending] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [dismissedEmote, setDismissedEmote] = useState(0);

  const [engine, setEngine] = useState<BilliardsEngine | null>(null);
  const [mode, setMode] = useState<GameMode>('fourball');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [tearCutscene, setTearCutscene] = useState<{key:string; tear:ClothTear; started:number} | null>(null);
  const [tearElapsed, setTearElapsed] = useState(0);
  const seenTears = useRef(new Set<string>());
  const practiceGameSerial = useRef(0);
  const configsRef = useRef<{ p0: PlayerConfig } | null>(null);
  const practiceSessionRef = useRef<Promise<string> | null>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);

  const room = useRoom();
  useEffect(() => { void identityApi.me().then(setAccount).catch(() => setAccount(null)); }, []);
  useEffect(() => {
    if (topMode !== 'profile' || !account) return;
    void identityApi.records().then(setRecords).catch(() => setRecords(null));
  }, [topMode, account]);
  const activeResult = topMode === 'local' ? (engine?.practiceResult ?? engine?.result) : room.snapshot?.result;
  const resultKey = activeResult ? JSON.stringify(activeResult) : '';
  const resultReason = activeResult?.reason;
  const audio = useGameFeelAudio();
  // Background music plays through menu/setup/lobby/match/results -- it's
  // meant to keep the whole session feeling alive, not just the menus -- and
  // only pauses for the cloth-tear cutscene's own dramatic beat. Account
  // screens (signup/login/profile) stay quiet.
  const musicShouldPlay = (topMode === 'menu' || topMode === 'local' || topMode === 'online') && !tearCutscene;
  const music = useBackgroundMusic(musicShouldPlay);
  const outcomeKind = hud?.lastOutcome?.kind;
  const outcomeMessage = hud?.lastOutcome?.message;
  const outcomeMoving = hud?.moving;
  // Resolved-shot sound cue (score/foul/miss/cloth-tear fanfare), gated the
  // same way the previous inline implementation was: only once the balls
  // have actually stopped moving, so it doesn't fire mid-shot.
  useEffect(() => {
    if (!outcomeKind || outcomeMoving) return;
    audio.playOutcome(outcomeKind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcomeKind, outcomeMessage, outcomeMoving]);
  // Cue-strike sound: fire once per shot, right as the balls start moving.
  const wasMovingRef = useRef(false);
  useEffect(() => {
    const moving = Boolean(hud?.moving);
    if (moving && !wasMovingRef.current) audio.playCueStrike(hud?.power ?? 0.5);
    wasMovingRef.current = moving;
  }, [hud?.moving, hud?.power, audio]);
  // Local-practice ball-ball/cushion impact sounds: drain the engine's event
  // log on its own rAF loop (independent of the Babylon render loop, which is
  // owned by another workstream) so sounds stay in sync with real contacts.
  useEffect(() => {
    if (topMode !== 'local' || !engine) return;
    let frame = 0;
    const tick = () => {
      audio.playEvents(engine.consumeNewEvents());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [topMode, engine, audio]);
  // Online: each snapshot's `events` field is already the delta since the
  // previous broadcast, so just play whatever's attached to the latest one.
  useEffect(() => {
    if (topMode !== 'online' || !room.snapshot) return;
    audio.playEvents(room.snapshot.events);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topMode, room.snapshot]);
  const currentTear = topMode === 'local' ? engine?.tear : room.snapshot?.tear;
  const tearKey = currentTear ? topMode === 'local'
    ? `local:${practiceGameSerial.current}:${currentTear.serial}:${currentTear.x}:${currentTear.y}`
    : `online:${room.snapshot?.roomId}:${currentTear.serial}:${currentTear.x}:${currentTear.y}` : '';
  useEffect(() => {
    const snap = room.snapshot;
    if (!snap || snap.phase !== 'playing' || snap.tear || snap.result) return;
    const prefix = `online:${snap.roomId}:`;
    for (const key of seenTears.current) if (key.startsWith(prefix)) seenTears.current.delete(key);
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(`damapan:${prefix}`)) sessionStorage.removeItem(key);
    }
  }, [room.snapshot?.roomId, room.snapshot?.phase, room.snapshot?.tear, room.snapshot?.result]);
  useEffect(() => {
    if (!currentTear || !tearKey || seenTears.current.has(tearKey)) return;
    seenTears.current.add(tearKey);
    const storageKey = `damapan:${tearKey}`;
    if (topMode === 'online' && sessionStorage.getItem(storageKey)) { setShowResult(true); return; }
    if (topMode === 'online') sessionStorage.setItem(storageKey, 'seen');
    setShowResult(false);
    setTearElapsed(0);
    setTearCutscene({key:tearKey, tear:currentTear, started:performance.now()});
  }, [currentTear, tearKey, topMode]);
  useEffect(() => {
    if (resultReason !== 'cloth-tear') setShowResult(Boolean(resultKey));
  }, [resultKey, resultReason]);
  useEffect(() => {
    if (!tearCutscene) return;
    const finish = () => {
      setTearCutscene(current => current?.key === tearCutscene.key ? null : current);
      setShowResult(true);
    };
    const interval = window.setInterval(() => setTearElapsed(performance.now() - tearCutscene.started), 100);
    const timeout = window.setTimeout(finish, Math.max(0, CLOTH_TEAR_DURATION_MS - (performance.now() - tearCutscene.started)));
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Space' && performance.now() - tearCutscene.started >= CLOTH_TEAR_SKIP_MS) finish();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.clearInterval(interval); window.clearTimeout(timeout); window.removeEventListener('keydown', onKey, true); };
  }, [tearCutscene]);
  useEffect(() => {
    if (room.snapshot?.phase !== 'playing') return;
    const timer = window.setTimeout(() => setHelpOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [room.snapshot?.phase]);
  const closeHelp = useCallback(() => {
    setHelpOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);
  useEffect(() => {
    const onHelpKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === '?' && topMode !== 'menu' && (engine || room.snapshot?.phase === 'playing')) {
        event.preventDefault();
        if (helpOpen) closeHelp(); else setHelpOpen(true);
      }
      if (event.key === 'Escape' && helpOpen) closeHelp();
    };
    window.addEventListener('keydown', onHelpKey);
    return () => window.removeEventListener('keydown', onHelpKey);
  }, [topMode, engine, room.snapshot?.phase, helpOpen, closeHelp]);

  const handleStart = (m: GameMode, p0: PlayerConfig) => {
    setTearCutscene(null); setShowResult(false);
    practiceGameSerial.current += 1;
    configsRef.current = { p0 };
    const session = practiceApi.start();
    void session.catch(() => {});
    practiceSessionRef.current = session;
    setPracticeError(null);
    setMode(m);
    setEngine(new BilliardsEngine(m, p0));
    setHelpOpen(true);
  };

  const handleRestart = () => {
    if (!configsRef.current) return;
    setTearCutscene(null); setShowResult(false);
    practiceGameSerial.current += 1;
    const session = practiceApi.start();
    void session.catch(() => {});
    practiceSessionRef.current = session;
    setPracticeError(null);
    setEngine(new BilliardsEngine(mode, configsRef.current.p0));
    setHelpOpen(true);
  };

  const rollPracticeTear = async (input: ShotInput, shotId: string): Promise<boolean> => {
    if (!practiceSessionRef.current) {
      const session = practiceApi.start();
      void session.catch(() => {});
      practiceSessionRef.current = session;
    }
    let sessionId: string;
    try { sessionId = await practiceSessionRef.current; }
    catch (error) { practiceSessionRef.current = null; throw error; }
    return practiceApi.roll(sessionId, shotId, input);
  };

  const authenticate = async (request: () => Promise<Account>) => {
    setIdentityPending(true); setIdentityError(null);
    try { const next = await request(); setAccount(next); setTopMode('menu'); }
    catch (error) { setIdentityError((error as Error).message); }
    finally { setIdentityPending(false); }
  };

  if (topMode === 'signup') return <SignUpScreen
    pending={identityPending} error={identityError}
    onSubmit={({nickname,password}) => authenticate(() => identityApi.signUp(nickname,password))}
    onSwitchToLogin={() => {setIdentityError(null);setTopMode('login');}}
    onBack={() => setTopMode('menu')}
  />;
  if (topMode === 'login') return <LoginScreen
    pending={identityPending} error={identityError}
    onSubmit={({nickname,password}) => authenticate(() => identityApi.logIn(nickname,password))}
    onSwitchToSignUp={() => {setIdentityError(null);setTopMode('signup');}}
    onBack={() => setTopMode('menu')}
  />;
  if (topMode === 'profile' && account) return <ProfileScreen
    user={{id:account.id,nickname:account.nickname,avatarSeed:account.avatarId,createdAt:account.createdAt}}
    connected={records !== null}
    recent={(records?.recent ?? []).map(match => {
      const mine = match.participants.find(player => player.accountId === account.id);
      const others = match.participants.filter(player => player.accountId !== account.id);
      return {id:match.id,mode:match.mode,opponentNicknames:others.map(player => player.nickname),result:mine?.outcome ?? 'loss' as const,scoreLine:match.participants.map(player=>`${player.nickname} ${player.score}`).join(' · '),endReason:match.reason,forfeitReason:mine?.forfeitReason ?? null,playedAt:match.playedAt};
    })}
    headToHead={Object.entries(records?.opponents ?? {}).map(([accountId,opponent]) => ({accountId,opponentNickname:opponent.nickname,wins:opponent.wins,losses:opponent.losses}))}
    overall={records?.overall ?? null}
    modes={records?.modes ?? null}
    onLogout={() => {void identityApi.logOut().then(() => {room.disconnect();setAccount(null);setRecords(null);setTopMode('menu');}).catch(error => setIdentityError((error as Error).message));}}
    onChangeNickname={async nickname => { const updated = await identityApi.changeNickname(nickname); setAccount(updated); }}
    onBack={() => setTopMode('menu')}
  />;

  if (topMode === 'menu') {
    return (
      <div className="screen-center">
        <MusicControl standalone muted={music.musicMuted} volume={music.musicVolume} onToggleMute={() => music.setMusicMuted(!music.musicMuted)} onVolumeChange={music.setMusicVolume} />
        <div className="panel home-panel">
          <div className="panel-kicker">DAMAPAN BILLIARDS</div>
          <h1><Brand /></h1>
          <div className="identity-entry">
            {account ? <button onClick={() => setTopMode('profile')}>내 기록 · {account.nickname}</button> : <><button onClick={() => setTopMode('login')}>로그인</button><button onClick={() => setTopMode('signup')}>회원가입</button></>}
          </div>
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
      return (
        <>
          <SetupScreen onStart={handleStart} />
          <MusicControl standalone muted={music.musicMuted} volume={music.musicVolume} onToggleMute={() => music.setMusicMuted(!music.musicMuted)} onVolumeChange={music.setMusicVolume} />
        </>
      );
    }
    return (
      <div className="game-root">
        <BabylonCanvas engine={engine} onHudUpdate={setHud} onRestartRequest={handleRestart} onMasseRoll={rollPracticeTear} onShotError={setPracticeError} helpOpen={helpOpen} tearFocus={tearCutscene?.tear ?? null} />
        <Hud snap={hud} />
        {tearCutscene && <ClothTearCutscene elapsed={tearElapsed} onSkip={() => { if (performance.now() - tearCutscene.started >= CLOTH_TEAR_SKIP_MS) {setTearCutscene(null);setShowResult(true);} }} />}
        {practiceError && <div className="practice-server-error" role="alert">{practiceError}</div>}
        {showResult && engine.practiceResult && <PracticeResultScreen result={engine.practiceResult} onAgain={handleRestart} onHome={() => {setEngine(null);setTopMode('menu');}} />}
        {showResult && engine.result && !engine.practiceResult && <ResultScreen result={engine.result} me={0} onRematch={handleRestart} onLobby={() => setEngine(null)} canReturnLobby onHome={() => {setEngine(null);setTopMode('menu');}} />}
        <div className="game-actions">
          <SoundControl muted={audio.muted} volume={audio.volume} onToggleMute={() => audio.setMuted(!audio.muted)} onVolumeChange={audio.setVolume} />
          <MusicControl muted={music.musicMuted} volume={music.musicVolume} onToggleMute={() => music.setMusicMuted(!music.musicMuted)} onVolumeChange={music.setMusicVolume} />
          <button className="help-trigger" onClick={event => { setHelpOpen(true); releasePointerFocus(event); }}>조작법 ?</button>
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
        {helpOpen && <HelpModal onClose={closeHelp} practice />}
      </div>
    );
  }

  // online mode
  if (!room.snapshot || room.snapshot.phase === 'lobby') {
    return (
      <>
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
        <MusicControl standalone muted={music.musicMuted} volume={music.musicVolume} onToggleMute={() => music.setMusicMuted(!music.musicMuted)} onVolumeChange={music.setMusicVolume} />
      </>
    );
  }

  const visibleEmote = room.lastEmote && room.lastEmote.serial !== dismissedEmote ? room.lastEmote : null;
  const emotePlayerIndex = visibleEmote ? room.snapshot.players.findIndex(player => player.sessionId === visibleEmote.sessionId) : -1;

  return (
    <div className="game-root">
      <MultiplayerBabylonCanvas
        snapshot={room.snapshot}
        mySessionId={room.sessionId}
        onShoot={room.shoot}
        onHudUpdate={setHud}
        helpOpen={helpOpen}
        tearFocus={tearCutscene?.tear ?? null}
      />
      {tearCutscene && <ClothTearCutscene elapsed={tearElapsed} onSkip={() => { if (performance.now() - tearCutscene.started >= CLOTH_TEAR_SKIP_MS) {setTearCutscene(null);setShowResult(true);} }} />}
      <Hud snap={hud} emote={visibleEmote && emotePlayerIndex >= 0 ? {
        playerIndex: emotePlayerIndex,
        serial: visibleEmote.serial,
        text: QUICK_EMOTES.find(emote => emote.id === visibleEmote.emoteId)?.label ?? '',
        onDone: () => setDismissedEmote(visibleEmote.serial),
      } : undefined} />
      {room.error && <div className="practice-server-error" role="alert">{room.error}</div>}
      {showResult && room.snapshot.result && <ResultScreen
        result={room.snapshot.result}
        me={room.snapshot.players.findIndex(player => player.sessionId === room.sessionId)}
        rematchReady={room.snapshot.players.map(player => room.snapshot!.rematchReady.includes(player.sessionId))}
        onRematch={() => room.rematchReady(!room.snapshot!.rematchReady.includes(room.sessionId ?? ''))}
        onLobby={room.returnLobby}
        canReturnLobby={room.sessionId === room.snapshot.hostSessionId}
        onHome={() => {room.disconnect();setTopMode('menu');}}
      />}
      <div className="game-actions">
        <SoundControl muted={audio.muted} volume={audio.volume} onToggleMute={() => audio.setMuted(!audio.muted)} onVolumeChange={audio.setVolume} />
        <MusicControl muted={music.musicMuted} volume={music.musicVolume} onToggleMute={() => music.setMusicMuted(!music.musicMuted)} onVolumeChange={music.setMusicVolume} />
        <EmotePicker onSend={room.sendEmote} muted={room.emotesMuted} onToggleMute={() => room.setEmotesMuted(value => !value)} />
        <button className="help-trigger" onClick={event => { setHelpOpen(true); releasePointerFocus(event); }}>조작법 ?</button>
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
      {helpOpen && <HelpModal onClose={closeHelp} backPenalty={room.snapshot.backPenalty} />}
    </div>
  );
}

function SoundControl({ muted, volume, onToggleMute, onVolumeChange }: { muted: boolean; volume: number; onToggleMute: () => void; onVolumeChange: (volume: number) => void }) {
  return (
    <div className="sound-control">
      <button
        type="button"
        className={`sound-mute ${muted ? 'muted' : ''}`}
        onClick={event => { onToggleMute(); releasePointerFocus(event); }}
        aria-pressed={muted}
        aria-label={muted ? '효과음 켜기' : '효과음 끄기'}
        title={muted ? '효과음 켜기' : '효과음 끄기'}
      >
        {muted ? '🔇' : '🔊'}
      </button>
      <input
        type="range"
        className="sound-volume"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        disabled={muted}
        onChange={event => onVolumeChange(Number(event.target.value))}
        onPointerUp={event => event.currentTarget.blur()}
        aria-label="효과음 볼륨"
      />
    </div>
  );
}

function MusicControl({ muted, volume, onToggleMute, onVolumeChange, standalone }: { muted: boolean; volume: number; onToggleMute: () => void; onVolumeChange: (volume: number) => void; standalone?: boolean }) {
  return (
    <div className={`sound-control music-control ${standalone ? 'standalone' : ''}`}>
      <button
        type="button"
        className={`sound-mute ${muted ? 'muted' : ''}`}
        onClick={event => { onToggleMute(); releasePointerFocus(event); }}
        aria-pressed={muted}
        aria-label={muted ? '배경음악 켜기' : '배경음악 끄기'}
        title={muted ? '배경음악 켜기' : '배경음악 끄기'}
      >
        {muted ? '🎵' : '🎶'}
      </button>
      <input
        type="range"
        className="sound-volume"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        disabled={muted}
        onChange={event => onVolumeChange(Number(event.target.value))}
        onPointerUp={event => event.currentTarget.blur()}
        aria-label="배경음악 볼륨"
      />
    </div>
  );
}

function HelpModal({ onClose, backPenalty, practice }: { onClose: () => void; backPenalty?: boolean; practice?: boolean }) {
  const rows = (items: readonly {keys:string;action:string}[]) => items.map(item => (
    <div key={item.action}><kbd>{item.keys}</kbd><span>{item.action}</span></div>
  ));
  return (
    <div className="help-backdrop" role="presentation" onMouseDown={event => {if (event.target === event.currentTarget) onClose();}}>
      <section className="help-dialog" role="dialog" aria-modal="true" aria-label="조작법">
        <div className="help-heading"><h2>조작법</h2><button onClick={onClose} aria-label="조작법 닫기">×</button></div>
        <h3 className="help-section-title">조준</h3>
        <div className="help-grid">{rows(CONTROL_MAP.aim)}</div>
        <h3 className="help-section-title">공통</h3>
        <div className="help-grid">{rows(CONTROL_MAP.common)}{practice && rows(CONTROL_MAP.practice)}</div>
        <p className="help-note">마세 모드는 M으로 켭니다. 큐는 75°로 고정되며 조준·당점·파워를 평소처럼 조절합니다.</p>
        {backPenalty && <p className="help-note">뒷빵: 4구에서 첫 유효 득점 전 상대 수구를 맞히는 빡마다 1점 감점됩니다.</p>}
        <button className="help-start" onClick={onClose}>경기 보기</button>
      </section>
    </div>
  );
}
