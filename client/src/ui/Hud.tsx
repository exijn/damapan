import { Avatar } from './avatars/Avatar';
import type { HudSnapshot } from '../render/BabylonCanvas';
import { impactMarker } from '../game/impactPoint';
import { EmoteBubble } from './social/EmoteBubble';

interface HudEmote {
  playerIndex: number;
  serial: number;
  text: string;
  onDone: () => void;
}

export function Hud({ snap, emote }: { snap: HudSnapshot | null; emote?: HudEmote }) {
  if (!snap) return null;

  const marker = impactMarker(snap.spinTop, snap.spinSide, snap.strokeMode);
  const spinDot = {
    left: `${marker.left}%`,
    top: `${marker.top}%`,
  };
  const cueCircleCx = snap.aimHint ? 80 + snap.aimHint.offset * 62 : 80;
  const cueSpinX = cueCircleCx + (marker.left - 50) / 100 * 62;
  const cueSpinY = 49 + (marker.top - 50) / 100 * 62;

  const showCushionCounter = snap.moving && (snap.mode === 'threecushion' || snap.reachedTarget[snap.turnIndex]);

  return (
    <div className="hud">
      {snap.contactFeedback && <div key={snap.contactFeedback.serial} className={`shot-contact-feedback ${snap.contactFeedback.kind}`} style={{left:snap.contactFeedback.x, top:snap.contactFeedback.y}} aria-live={snap.contactFeedback.label ? 'polite' : 'off'}>
        <span className="shot-contact-ring" />{snap.contactFeedback.label && <span className="shot-contact-label">{snap.contactFeedback.label}</span>}
      </div>}
      {snap.breakCountdown !== null && (
        <div className="break-countdown-overlay" role="status" aria-live="polite">
          <div key={snap.breakCountdown} className="break-countdown-number">{snap.breakCountdown}</div>
          <div className="break-countdown-caption">조작법을 확인하세요 · 곧 초구가 시작됩니다</div>
        </div>
      )}
      <div className="hud-upper">
        <div className="hud-top">
          <div className={`scoreboard players-${snap.playerNames.length}`}>
            {snap.playerNames.map((_, index) => <PlayerPlate key={index} index={index} snap={snap} emote={emote?.playerIndex === index ? emote : undefined} />)}
          </div>

          <div className="hud-center-top">
            {snap.playerNames.length === 1 && <div className="hud-mode-pill practice-cue-color"><i className={`score-ball ${snap.cueBallIds[0]}`} /> 현재 수구 · {snap.cueBallIds[0] === 'yellow' ? '노란 공' : '흰 공'}</div>}
            {snap.turnRemainingSeconds !== null && <div className={`turn-clock ${snap.turnRemainingSeconds <= 10 ? 'warning' : ''}`} aria-label={`남은 시간 ${snap.turnRemainingSeconds}초`}>{Math.floor(snap.turnRemainingSeconds / 60)}:{String(snap.turnRemainingSeconds % 60).padStart(2, '0')}</div>}
            <div className="hud-mode-pill">{snap.mode === 'fourball' ? '4구' : '3구 · 쓰리쿠션'}</div>
            {snap.backPenalty && <div className="hud-mode-pill">뒷빵 켜짐</div>}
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
              <i className={`score-ball ${snap.cueBallIds[snap.turnIndex] === 'yellow' ? 'yellow' : 'white'}`} aria-hidden="true" />
              {snap.turnName} 차례
              {snap.moving && <span className="hud-moving"> · 공 이동 중</span>}
              {snap.playerNames.length > 1 && <span className="hud-next-player">다음 · {snap.playerNames[(snap.turnIndex + 1) % snap.playerNames.length]}</span>}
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

      {snap.showAimPanel && <div className="contact-panel" aria-label="첫 충돌 두께 보조">
        <div className="contact-panel-title">첫 충돌</div>
        {snap.aimHint ? (
          <>
            <svg className="contact-diagram" viewBox="0 0 160 102" role="img" aria-label="수구 당점과 첫 충돌 공의 겹침">
              <circle cx="80" cy="49" r="31" className={`contact-target contact-${snap.aimHint.target}`} />
              <circle cx={cueCircleCx} cy="49" r="31" className="contact-cue" />
              <line x1={cueCircleCx - 14} y1="49" x2={cueCircleCx + 14} y2="49" className="contact-cue-cross" />
              <line x1={cueCircleCx} y1="35" x2={cueCircleCx} y2="63" className="contact-cue-cross" />
              <circle cx={cueSpinX} cy={cueSpinY} r="3.2" className="contact-cue-dot" />
              <path d="M18 94h124" className="contact-baseline" />
            </svg>
            <div className="contact-panel-caption">{snap.aimHint.target === 'red' ? '빨간 공' : snap.aimHint.target === 'white' ? '흰 공' : '노란 공'}</div>
          </>
        ) : (
          <>
            <svg className="contact-diagram" viewBox="0 0 160 102" role="img" aria-label="수구 당점">
              <circle cx="80" cy="49" r="31" className="contact-cue contact-cue-only" />
              <line x1="66" y1="49" x2="94" y2="49" className="contact-cue-cross" />
              <line x1="80" y1="35" x2="80" y2="63" className="contact-cue-cross" />
              <circle cx={cueSpinX} cy={cueSpinY} r="3.2" className="contact-cue-dot" />
              <path d="M18 94h124" className="contact-baseline" />
            </svg>
            <div className="contact-panel-caption">첫 접촉 없음</div>
          </>
        )}
        <div className="contact-panel-note">현재 당점과 파워로 예측한 첫 접촉</div>
      </div>}
      <div className="hud-dock">
        <div className="hud-dock-row">
              <div className="hud-power">
                <span className="hud-field-label">파워</span>
                <div className="bar">
                  <div className="bar-fill" style={{ width: `${snap.power * 100}%` }} />
                </div>
                <span className="hud-field-value">{Math.round(snap.power * 100)}%</span>
              </div>

              <div className="hud-spin">
                <span className="hud-field-label">당점 · {snap.strokeMode === 'masse' ? '탑뷰 기준' : '큐 기준'}</span>
                <div className="spin-box">
                  <div className="spin-cross-h" />
                  <div className="spin-cross-v" />
                  <div className="spin-dot" style={spinDot} />
                </div>
                <span className="hud-field-label">{snap.strokeMode === 'masse' ? '↑ 상단 쿠션 · → 우측 쿠션' : '↑ 공 위 · → 큐 오른쪽'}</span>
              </div>

              {snap.strokeMode === 'masse' && <div className="hud-camera-pill dig-warning">마세 · 큐 75°</div>}

          <div className="hud-camera-pill">{snap.cameraMode === 'top' ? '탑뷰' : '수구 뒤'} · C</div>
        </div>
      </div>
    </div>
  );
}

function PlayerPlate({ index, snap, align, emote }: { index: number; snap: HudSnapshot; align?: 'right'; emote?: HudEmote }) {
  const finishMin = snap.finishCushionMins[index];
  const showFinishHint = snap.mode === 'fourball';
  return (
    <div className={`player-plate ${snap.turnIndex === index ? 'active' : ''} ${snap.forfeited[index] ? 'forfeited' : ''} ${align === 'right' ? 'align-right' : ''}`}>
      <Avatar seed={snap.avatarIds[index] ?? snap.playerNames[index] + index} className="player-plate-avatar" />
      <div className="player-plate-body">
        <span className="player-plate-name">
          {snap.turnIndex === index && <i className={`score-ball ${snap.cueBallIds[index] === 'yellow' ? 'yellow' : 'white'}`} aria-hidden="true" />}
          {snap.playerNames[index]}
        </span>
        <span className={`player-plate-score ${snap.scores[index] < 0 ? 'negative' : ''}`}>
          <span key={snap.scores[index]} className="score-digit">{snap.scores[index]}</span>
          {snap.mode === 'fourball' && <span className="player-plate-target">/{snap.targets[index]}</span>}
        </span>
        {snap.forfeited[index] && <span className="player-plate-finish">몰수패 · 턴 제외</span>}
        {showFinishHint && (
          <span className={`player-plate-finish ${snap.reachedTarget[index] ? 'ready' : ''}`}>◇ {snap.reachedTarget[index] ? '마무리' : '목표 후'} · 쿠션 {finishMin}+</span>
        )}
      </div>
      {emote && <div className="player-plate-emote"><EmoteBubble key={emote.serial} text={emote.text} onDone={emote.onDone} /></div>}
    </div>
  );
}
