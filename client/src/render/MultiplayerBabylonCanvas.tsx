import { contactHint } from './contactHint';
import { GameControls, type StrokeMode } from './gameControls';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { canShowInitialGuide } from '../game/initialTravelGuide';
import { simulateAimPreview, type AimPreview } from '../game/aimPreview';
import { createBall } from '../game/physics';
import type { ShotInput } from '../game/types';
import type { RoomSnapshot } from '../net/types';
import type { CameraMode, HudSnapshot } from './BabylonCanvas';
import { buildTableScene, fitTopCamera, positionCue, updateBehindCamera, updateInitialGuide } from './sceneSetup';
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
    let lastGuideAt = 0;
    let cameraMode: CameraMode = 'top';

    const controls = new GameControls();
    let lastAimedTurnSessionId: string | null = null;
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
      const action = controls.keyDown(e, helpOpenRef.current);
      if (action === 'shoot') {
        if (isMyTurn() && !pendingShot) { pendingShot = { at: performance.now(), ...controls.shotInput() }; cameraMode = 'top'; scene.activeCamera = topCamera; }
      }
      if (action === 'cycle' && isMyTurn() && !pendingShot) {
        cameraMode = cameraMode === 'top' ? 'behind' : 'top';
        scene.activeCamera = cameraMode === 'top' ? topCamera : behindCamera;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => controls.keyUp(e);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => { controls.clear(); pendingShot = null; };
    window.addEventListener('blur', clearKeys);

    babylonEngine.runRenderLoop(() => {
      const snap = snapshotRef.current;
      if (snap.turnSessionId !== previousTurnSessionId || !isMyTurn()) {
        previousTurnSessionId = snap.turnSessionId;
        if (cameraMode !== 'top') { cameraMode = 'top'; scene.activeCamera = topCamera; }
      }

      if (isMyTurn() && snap.turnSessionId !== lastAimedTurnSessionId && snap.balls.length) {
        const cueId = snap.players[snap.turnIndex]?.cueBallId;
        const cue = snap.balls.find(ball => ball.id === cueId);
        if (cue) { controls.aimAngle = angleToNearestRed(cue, snap.balls); lastAimedTurnSessionId = snap.turnSessionId; }
      }

      if (!GameControls.ownsFocus(helpOpenRef.current)) { controls.clear(); pendingShot = null; }

      if (pendingShot && !isMyTurn()) pendingShot = null;
      if (pendingShot && performance.now() - pendingShot.at >= 180) { onShoot(pendingShot); pendingShot = null; }
      controls.tick(GameControls.ownsFocus(helpOpenRef.current) && isMyTurn() && !pendingShot);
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
        aimMode: true, normalShot: controls.stroke === 'normal', pendingShot: Boolean(pendingShot),
      });
      if (canGuide && cueBallForDisplay) {
        const now = performance.now();
        const key = `${cueBallForDisplay.id}|${controls.aimAngle.toFixed(4)}|${controls.power.toFixed(3)}|${controls.spinTop.toFixed(3)}|${controls.spinSide.toFixed(3)}|${controls.stroke}|${cueBallForDisplay.x.toFixed(4)}|${cueBallForDisplay.y.toFixed(4)}`;
        if (key !== lastGuideKey && now - lastGuideAt >= 70) {
          lastGuideKey = key;
          lastGuideAt = now;
          const simBalls = snap.balls.map((b) => createBall(b.id, { x: b.x, y: b.y }, spec.ballRadius, spec.ballMass));
          lastGuide = simulateAimPreview(cueBallForDisplay.id, simBalls, controls.shotInput(), spec);
        }
      } else {
        lastGuide = null;
        lastGuideKey = '';
      }
      updateInitialGuide(aimGuide, aimGuideContinuation, objectBallGuide, canGuide && cueBallForDisplay ? lastGuide : null);

      if (isMyTurn() && cueBallForDisplay) {
        cueIndicator.setEnabled(true);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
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
        aimHint: contactHint(cueBallForDisplay, snap.balls, controls.aimAngle, canGuide, spec),
        cueBallIds: snap.players.map(p => p.cueBallId),
        showAimPanel: canGuide,
        turnRemainingSeconds: snap.deadlineAt === null ? null : Math.max(0, Math.ceil((snap.deadlineAt - snap.serverNow - (Date.now() - snapshotReceivedAt.current)) / 1000)),
        mode: snap.mode,
        turnName: turnPlayer ? `${turnPlayer.name}${mine ? ' (나)' : ' (상대)'}` : '',
        turnIndex: snap.turnIndex,
        playerNames: snap.players.map(p => p.name),
        avatarIds: snap.players.map(p => p.avatarId ?? null),
        scores: snap.players.map(p => p.score),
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
      });

      scene.render();
    });

    const onResize = () => { babylonEngine.resize(); fitTopCamera(topCamera, spec, canvas); normalCameraRadius = topCamera.radius; };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('resize', onResize);
      babylonEngine.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mySessionId]);

  return <canvas ref={canvasRef} className="table-canvas" tabIndex={0} />;
}
