import { contactHint } from './contactHint';
import { DEFAULT_POWER, GameControls, releaseBackswing, type StrokeMode } from './gameControls';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { canShowInitialGuide } from '../game/initialTravelGuide';
import { simulateAimPreview, AIM_PREVIEW_POWER, type AimPreview } from '../game/aimPreview';
import { ShotFeedbackTracker, type ShotVisual } from '../game/shotFeedback';
import { createBall } from '../game/physics';
import type { ShotInput } from '../game/types';
import type { RoomSnapshot } from '../net/types';
import type { CameraMode, HudSnapshot } from './BabylonCanvas';
import { buildTableScene, constrainCueMovement, fitTopCamera, positionCue, projectTablePoint, updateBehindCamera, updateInitialGuide } from './sceneSetup';
import { angleToNearestRed } from '../game/nearestTarget';
import { updateTearVisual, type ClothTear } from './clothTearVisual';
import { focusClothTear } from './clothTearCamera';

interface Props {
  snapshot: RoomSnapshot;
  mySessionId: string | null;
  onShoot: (input: ShotInput) => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  helpOpen: boolean;
  tearFocus: ClothTear | null;
}

export function MultiplayerBabylonCanvas({ snapshot, mySessionId, onShoot, onHudUpdate, helpOpen, tearFocus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  const tearFocusRef = useRef(tearFocus);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);
  useEffect(() => { tearFocusRef.current = tearFocus; }, [tearFocus]);
  const snapshotRef = useRef(snapshot);
  const snapshotReceivedAt = useRef(0);
  useEffect(() => { snapshotRef.current = snapshot; snapshotReceivedAt.current = Date.now(); }, [snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[snapshot.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, aimGuide, aimGuideContinuation, objectBallGuide, tearMesh, topCamera, behindCamera } = buildTableScene(
      canvas,
      snapshotRef.current.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; mode: StrokeMode } | null = null;
    let lastGuide: AimPreview | null = null;
    let lastGuideKey = '';
    let cameraMode: CameraMode = 'top';
    const feedback = new ShotFeedbackTracker();
    let contactFeedback: ShotVisual | null = null;
    let feedbackUntil = 0;
    let processedSnapshot = snapshotRef.current;
    let feedbackMoving = processedSnapshot.moving;
    let feedbackOutcome = processedSnapshot.lastOutcome?.message ?? null;
    let shotCueId = processedSnapshot.activeCueColor ?? 'white';
    let shotEverScored = processedSnapshot.players[processedSnapshot.turnIndex]?.everScored ?? false;
    const showFeedback = (visual: ShotVisual | null) => {
      if (visual) { contactFeedback = visual; feedbackUntil = performance.now() + (visual.label ? 1350 : 360); }
    };

    const controls = new GameControls();
    let lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
    let lastAimedTurnSessionId: string | null = null;
    // Edge-detected separately from turnSessionId: a player who scores and
    // keeps the turn has the SAME turnSessionId across two shots in a row,
    // so comparing only turnSessionId misses the reset on a repeat turn.
    // "moving just stopped" fires on every new shot opportunity instead,
    // including that case.
    let previousMoving = snapshot.moving;
    let previousTurnSessionId = snapshot.turnSessionId;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);
    let normalCameraRadius = topCamera.radius;
    let restoringTearCamera = false;

    const isMyTurn = () => {
      const s = snapshotRef.current;
      return !tearFocusRef.current && s.phase === 'playing' && !s.moving && s.turnSessionId === mySessionId;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (tearFocusRef.current) { e.preventDefault(); return; }
      // canShootNow gates whether Space is even allowed to start a charge --
      // off-turn, this is false, so there is nothing later to withhold from
      // the server: the charge never exists in the first place.
      const action = controls.keyDown(e, helpOpenRef.current, isMyTurn() && !pendingShot);
      if (action === 'cycle' && isMyTurn() && !pendingShot) {
        cameraMode = cameraMode === 'top' ? 'behind' : 'top';
        scene.activeCamera = cameraMode === 'top' ? topCamera : behindCamera;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const canRelease = GameControls.ownsFocus(helpOpenRef.current) && isMyTurn() && !pendingShot;
      const action = controls.keyUp(e, canRelease);
      // Re-validated against the latest snapshot right here, not a stale
      // flag captured at keydown -- a charge that survived to release still
      // cannot fire if the turn or shot-pending state changed in between.
      if (action === 'shoot' && isMyTurn() && !pendingShot) {
        pendingShot = { at: performance.now(), ...controls.shotInput() };
        cameraMode = 'top'; scene.activeCamera = topCamera;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => { controls.clear(); pendingShot = null; };
    window.addEventListener('blur', clearKeys);
    const cancelOnUiPointer = (event: PointerEvent) => { if (event.target !== canvas) controls.clear(); };
    window.addEventListener('pointerdown', cancelOnUiPointer, true);

    babylonEngine.runRenderLoop(() => {
      const snap = snapshotRef.current;
      if (snap !== processedSnapshot) {
        if (snap.moving && !feedbackMoving && !snap.openingBreak) {
          feedback.reset();
          shotCueId = snap.activeCueColor ?? 'white';
          shotEverScored = snap.players[snap.turnIndex]?.everScored ?? false;
          feedbackOutcome = null;
        }
        if (!snap.openingBreak && snap.events.length) {
          showFeedback(feedback.contact(snap.events, snap.mode, shotCueId, snap.backPenalty, shotEverScored));
        }
        if (!snap.moving && snap.lastOutcome && (feedbackMoving || feedbackOutcome !== snap.lastOutcome.message)) {
          const cue = snap.balls.find(ball => ball.id === shotCueId);
          showFeedback(feedback.final(snap.lastOutcome, cue ?? {x:0,y:0}));
          feedbackOutcome = snap.lastOutcome.message;
        }
        feedbackMoving = snap.moving;
        processedSnapshot = snap;
      }
      if (snap.turnSessionId !== previousTurnSessionId || !isMyTurn()) {
        previousTurnSessionId = snap.turnSessionId;
        if (cameraMode !== 'top') { cameraMode = 'top'; scene.activeCamera = topCamera; }
      }

      // New-shot-opportunity edge: a genuine turn handoff (turnSessionId
      // changed) OR this player's own repeat turn (same turnSessionId, but
      // the previous shot just finished moving). Either way, re-aim at the
      // nearest red and reset power; the player's own prepared tip/spin is
      // deliberately left alone (see the corrected off-turn spec).
      const justSettled = previousMoving && !snap.moving;
      previousMoving = snap.moving;
      if (isMyTurn() && snap.balls.length && (snap.turnSessionId !== lastAimedTurnSessionId || justSettled)) {
        const cueId = snap.players[snap.turnIndex]?.cueBallId;
        const cue = snap.balls.find(ball => ball.id === cueId);
        if (cue) {
          controls.aimAngle = angleToNearestRed(cue, snap.balls);
          controls.power = DEFAULT_POWER;
          lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
          lastAimedTurnSessionId = snap.turnSessionId;
        }
      }

      if (!GameControls.ownsFocus(helpOpenRef.current)) { controls.clear(); pendingShot = null; }
      // Defensive cancels for a charge already in progress: losing the turn
      // or the balls starting to move are both "this shot can no longer
      // happen" -- never let either silently carry through to a fire.
      if (!isMyTurn() && controls.charging) controls.cancelCharge();
      if (snap.moving && controls.charging) controls.cancelCharge();

      if (pendingShot && !isMyTurn()) pendingShot = null;
      if (pendingShot && performance.now() - pendingShot.at >= 180) { onShoot(pendingShot); pendingShot = null; }
      // Off-turn, aim/power/shooting are fully inert (canAim=false), but the
      // viewer can still dial in their own tip/spin to prepare for next time
      // -- purely local, never touches the active shooter's cue or the
      // server. canAdjustTip stays gated on focus/phase/not-mid-shot only.
      const canAimNow = GameControls.ownsFocus(helpOpenRef.current) && isMyTurn() && !pendingShot;
      const canAdjustTipNow = GameControls.ownsFocus(helpOpenRef.current) && !tearFocusRef.current
        && snap.phase === 'playing' && (isMyTurn() ? !pendingShot : true);
      const previousCue = lastCuePlacement;
      controls.tick(canAimNow, canAdjustTipNow);
      if (canAimNow) {
        const active = snap.balls.find(b => b.id === snap.activeCueColor);
        if (active) {
          const valid = constrainCueMovement(active, snap.balls, previousCue,
            {angle:controls.aimAngle,top:controls.spinTop,side:controls.spinSide}, spec.ballRadius, spec, controls.stroke);
          controls.aimAngle = valid.angle; controls.spinTop = valid.top; controls.spinSide = valid.side;
        }
      }
      lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
      controls.discard();
      for (const ball of snap.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) {
          mesh.position.set(ball.x, spec.ballRadius + (ball.height ?? 0), ball.y);
          if (ball.orientation) mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation);
          // The ball that caused the tear stays put and visible -- it sits
          // exactly over the puncture, which is what hides it during the
          // close-up cutscene. Hiding the ball here would expose the tear.
          mesh.setEnabled(true);
        }
      }
      updateTearVisual(tearMesh, snap.tear, performance.now(), tearStarted);
      restoringTearCamera = focusClothTear(topCamera, tearFocusRef.current, normalCameraRadius, babylonEngine.getDeltaTime() / 1000, restoringTearCamera);

      const myCueBallId = snap.players.find((p) => p.sessionId === mySessionId)?.cueBallId;
      const activeCueBallId = snap.players[snap.turnIndex]?.cueBallId;
      const cueBallForDisplay = snap.balls.find((b) => b.id === (isMyTurn() ? myCueBallId : activeCueBallId));
      const canGuide = canShowInitialGuide({
        currentTurn: snap.turnSessionId === mySessionId && snap.phase === 'playing', stationary: !snap.moving,
        inputAvailable: GameControls.ownsFocus(helpOpenRef.current),
        aimMode: true, pendingShot: Boolean(pendingShot),
      });
      if (canGuide && cueBallForDisplay) {
        // power excluded here too -- see the matching comment in BabylonCanvas.tsx.
        const key = `${cueBallForDisplay.id}|${controls.aimAngle.toFixed(4)}|${controls.spinTop.toFixed(3)}|${controls.spinSide.toFixed(3)}|${controls.stroke}|${cueBallForDisplay.x.toFixed(4)}|${cueBallForDisplay.y.toFixed(4)}`;
        if (key !== lastGuideKey) {
          lastGuideKey = key;
          const simBalls = snap.balls.map((b) => createBall(b.id, { x: b.x, y: b.y }, spec.ballRadius, spec.ballMass));
          lastGuide = simulateAimPreview(cueBallForDisplay.id, simBalls, { ...controls.shotInput(), power: AIM_PREVIEW_POWER }, spec);
        }
      } else {
        lastGuide = null;
        lastGuideKey = '';
      }
      updateInitialGuide(aimGuide, aimGuideContinuation, objectBallGuide, canGuide && cueBallForDisplay ? lastGuide : null);

      if (isMyTurn() && cueBallForDisplay) {
        cueIndicator.setEnabled(true);
        const stroke = pendingShot
          ? releaseBackswing(pendingShot.power, performance.now() - pendingShot.at)
          : controls.chargeBackswing;
        positionCue(cueIndicator, cueBallForDisplay.x, cueBallForDisplay.y, controls.aimAngle, controls.spinTop, controls.spinSide, controls.stroke === 'masse' ? 75*Math.PI/180 : 0, spec.ballRadius, stroke, spec, controls.stroke);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind' && cueBallForDisplay) {
        updateBehindCamera(behindCamera, cueBallForDisplay.x, cueBallForDisplay.y, controls.aimAngle);
      }

      const turnPlayer = snap.players[snap.turnIndex];
      const mine = turnPlayer?.sessionId === mySessionId;
      onHudUpdate({
        aimHint: contactHint(lastGuide, canGuide && Boolean(cueBallForDisplay)),
        cueBallIds: snap.players.map(p => p.cueBallId),
        showAimPanel: canGuide,
        turnRemainingSeconds: snap.deadlineAt === null ? null : Math.max(0, Math.ceil((snap.deadlineAt - snap.serverNow - (Date.now() - snapshotReceivedAt.current)) / 1000)),
        mode: snap.mode,
        turnName: turnPlayer ? `${turnPlayer.name}${mine ? ' (나)' : ' (상대)'}` : '',
        turnIndex: snap.turnIndex,
        playerNames: snap.players.map(p => p.name),
        avatarIds: snap.players.map(p => p.avatarId ?? null),
        scores: snap.players.map((p, index) => p.score + (index === snap.turnIndex ? feedback.previewPoint : 0)),
        targets: snap.players.map(p => p.targetScore),
        finishCushionMins: snap.players.map(p => p.finishCushionMin),
        reachedTarget: snap.players.map(p => p.reachedTarget),
        forfeited: snap.players.map(p => p.forfeited),
        liveCushionCount: snap.liveCushionCount,
        power: controls.power,
        spinTop: controls.spinTop,
        spinSide: controls.spinSide,
        elevation: controls.stroke === 'masse' ? 75*Math.PI/180 : 0,
        strokeMode: controls.stroke,
        backPenalty: snap.backPenalty,
        cameraMode,
        moving: snap.moving,
        winnerName: snap.winnerIndex !== null ? (snap.players[snap.winnerIndex]?.name ?? null) : null,
        lastOutcome: snap.lastOutcome,
        breakCountdown: null,
        contactFeedback: contactFeedback && performance.now() < feedbackUntil ? {...contactFeedback, ...projectTablePoint(scene, canvas, contactFeedback.x, contactFeedback.y)} : null,
        previewPoint: feedback.previewPoint,
      });

      scene.render();
    });

    const onResize = () => { babylonEngine.resize(); fitTopCamera(topCamera, spec, canvas); normalCameraRadius = topCamera.radius; };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('pointerdown', cancelOnUiPointer, true);
      window.removeEventListener('resize', onResize);
      babylonEngine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mySessionId]);

  return <canvas ref={canvasRef} className="table-canvas" tabIndex={0} />;
}
