import { Avatar } from './avatars/Avatar';
import type { HudSnapshot } from '../render/BabylonCanvas';

/**
 * `inputMode` isn't part of HudSnapshot yet — Codex owns that file (camera/
 * input logic) and hasn't added it. This extends the type locally so the
 * compact mode indicator below lights up the moment Codex supplies the
 * field, without needing to touch BabylonCanvas.tsx. Until then it's
 * simply undefined and the indicator/decluttering stays off (no fake state).
 */
type HudSnapshotWithInputMode = HudSnapshot & { inputMode?: 'aim' | 'camera' };

export function Hud({ snap: snapIn }: { snap: HudSnapshot | null }) {
  const snap = snapIn as HudSnapshotWithInputMode | null;
  if (!snap) return null;

  const spinDot = {
    left: `${50 + snap.spinSide * 38}%`,
    top: `${50 - snap.spinTop * 38}%`,
  };

  const showCushionCounter = snap.moving && (snap.mode === 'threecushion' || snap.reachedTarget[snap.turnIndex]);
  const inCameraMode = snap.inputMode === 'camera';

  return (
    <div className="hud">
      <div className="hud-upper">
        <div className="hud-top">
          <div className="scoreboard">
            {snap.playerNames.map((_, index) => <PlayerPlate key={index} index={index} snap={snap} />)}
          </div>

          <div className="hud-center-top">
            <div className="hud-mode-pill">{snap.mode === 'fourball' ? '4구' : '3구 · 쓰리쿠션'}</div>
            {showCushionCounter && (
              <div className="hud-cushion-counter">
                쿠션 <span>{snap.liveCushionCount}</span>
                {snap.mode === 'threecushion' && <span className="hud-cushion-target">/3</span>}
              </div>
            )}
          </div>


        </div>

        <div className="hud-center">
          {snap.winnerName ? (
            <div className="hud-banner hud-banner-win">{snap.winnerName} 승리 · R 키로 재시작</div>
          ) : (
            <div className="hud-banner">
              {snap.turnName} 차례
              {snap.moving && <span className="hud-moving"> · 공 이동 중</span>}
            </div>
          )}

          {snap.lastOutcome && (
            <div
              key={snap.lastOutcome.message}
              className={`hud-outcome outcome-${snap.lastOutcome.kind} ${snap.lastOutcome.kind === 'score' || snap.lastOutcome.kind === 'finish-win' ? 'score-celebrate' : ''}`}
            >
              {snap.lastOutcome.message}
            </div>
          )}
        </div>
      </div>

      {snap.aimHint && <div className="contact-panel" aria-label="첫 충돌 두께 보조">
        <div className="contact-panel-title">첫 충돌</div>
        {snap.aimHint ? (
          <>
            <svg className="contact-diagram" viewBox="0 0 160 102" role="img" aria-label="수구와 첫 충돌 공의 겹침">
              <circle cx="80" cy="49" r="31" className={`contact-target contact-${snap.aimHint.target}`} />
              <circle cx={80 - snap.aimHint.offset * 62} cy="49" r="31" className="contact-cue" />
              <path d="M18 94h124" className="contact-baseline" />
            </svg>
            <div className="contact-panel-caption">{snap.aimHint.target === 'red' ? '빨간 공' : snap.aimHint.target === 'white' ? '흰 공' : '노란 공'}</div>
          </>
        ) : null}
        <div className="contact-panel-note">첫 쿠션 전 직선 기준 · 횡회전 제외</div>
      </div>}
      <div className="hud-dock">
        <div className="hud-dock-row">
          {snap.inputMode && (
            <div className={`hud-camera-pill hud-input-mode-pill ${inCameraMode ? 'camera' : 'aim'}`}>
              {inCameraMode ? '카메라 모드' : '조준 모드'} · V
            </div>
          )}

          {!inCameraMode && (
            <>
              <div className="hud-power">
                <span className="hud-field-label">파워</span>
                <div className="bar">
                  <div className="bar-fill" style={{ width: `${snap.power * 100}%` }} />
                </div>
                <span className="hud-field-value">{Math.round(snap.power * 100)}%</span>
              </div>

              <div className="hud-spin">
                <span className="hud-field-label">당점</span>
                <div className="spin-box">
                  <div className="spin-cross-h" />
                  <div className="spin-cross-v" />
                  <div className="spin-dot" style={spinDot} />
                </div>
              </div>

              <div className="hud-camera-pill">큐 높이 {Math.round(snap.elevation * 180 / Math.PI)}° · Ctrl+↑↓</div>
              {snap.elevation >= .28 && snap.spinTop <= -.55 && snap.power >= .35 && (
                <div className="hud-camera-pill dig-warning">찍어치기 · 천 파손 1%</div>
              )}
            </>
          )}

          <div className="hud-camera-pill">{snap.cameraMode === 'top' ? '탑뷰' : snap.cameraMode === 'behind' ? '수구 뒤' : '자유 시점'} · C</div>
        </div>
      </div>
    </div>
  );
}

function PlayerPlate({ index, snap, align }: { index: number; snap: HudSnapshot; align?: 'right' }) {
  const finishMin = snap.finishCushionMins[index];
  const showFinishHint = snap.mode === 'fourball';
  return (
    <div className={`player-plate ${snap.turnIndex === index ? 'active' : ''} ${snap.forfeited[index] ? 'forfeited' : ''} ${align === 'right' ? 'align-right' : ''}`}>
      <span className="player-plate-name">
        <Avatar seed={snap.playerNames[index] + index} size={18} />
        <i className={`score-ball ${index % 2 === 0 ? 'white' : 'yellow'}`} />
        {snap.playerNames[index]}
        {snap.turnIndex === index && <small> · 차례</small>}
      </span>
      <span className="player-plate-score">
        <span key={snap.scores[index]} className="score-digit">{snap.scores[index]}</span>
        <span className="player-plate-target">/{snap.targets[index]}</span>
      </span>
      {snap.forfeited[index] && <span className="player-plate-finish">몰수패 · 턴 제외</span>}
      {showFinishHint && (
        <span className={`player-plate-finish ${snap.reachedTarget[index] ? 'ready' : ''}`}>◇ {snap.reachedTarget[index] ? '마무리' : '목표 후'} · 쿠션 {finishMin}+</span>
      )}
    </div>
  );
}
