import { contactHint } from './contactHint';
import { GameControls, isDirectionalKey, type StrokeMode } from './gameControls';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { canShowInitialGuide, initialTravelGuide } from '../game/initialTravelGuide';
import type { ShotInput } from '../game/types';
import type { RoomSnapshot } from '../net/types';
import type { CameraMode, HudSnapshot } from './BabylonCanvas';
import { buildTableScene, fitTopCamera, moveFreeCamera, positionCue, resetFreeCamera, updateBehindCamera, updateInitialGuide, updateTearVisual } from './sceneSetup';

interface Props {
  snapshot: RoomSnapshot;
  mySessionId: string | null;
  onShoot: (input: ShotInput) => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  helpOpen: boolean;
}

export function MultiplayerBabylonCanvas({ snapshot, mySessionId, onShoot, onHudUpdate, helpOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);
  const snapshotRef = useRef(snapshot);
  useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[snapshot.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, aimGuide, tearMesh, topCamera, behindCamera, freeCamera } = buildTableScene(
      canvas,
      snapshotRef.current.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; mode: StrokeMode } | null = null;
    let cameraMode: CameraMode = 'top';

    const controls = new GameControls();
    let initialAimSet = false;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);

    const isMyTurn = () => {
      const s = snapshotRef.current;
      return s.phase === 'playing' && !s.moving && s.turnSessionId === mySessionId;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const action = controls.keyDown(e, helpOpenRef.current);
      if (action === 'shoot') {
        if (isMyTurn() && !pendingShot) pendingShot = { at: performance.now(), ...controls.shotInput() };
      }
      if (action === 'cycle') {
        cameraMode = cameraMode === 'top' ? 'behind' : cameraMode === 'behind' ? 'free' : 'top';
        topCamera.detachControl(); freeCamera.detachControl();
        if (cameraMode === 'top') {
          scene.activeCamera = topCamera;
        } else if (cameraMode === 'behind') {
          scene.activeCamera = behindCamera;
        } else {
          scene.activeCamera = freeCamera;
          if (controls.mode === 'camera') freeCamera.attachControl(canvas, true);
        }
      }
      if (action === 'mode' && controls.mode === 'camera' && cameraMode !== 'free') {
        resetFreeCamera(freeCamera, spec);
        cameraMode = 'free'; scene.activeCamera = freeCamera; freeCamera.attachControl(canvas, true);
      }
      if (action === 'mode' && controls.mode === 'aim') freeCamera.detachControl();
      if (action === 'mode' && controls.mode === 'camera' && cameraMode === 'free') freeCamera.attachControl(canvas, true);
      if (controls.mode === 'camera' && cameraMode !== 'free' && GameControls.ownsFocus(helpOpenRef.current) && isDirectionalKey(e.key)) {
        resetFreeCamera(freeCamera, spec);
        cameraMode = 'free'; scene.activeCamera = freeCamera; freeCamera.attachControl(canvas, true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => controls.keyUp(e);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => { controls.clear(); pendingShot = null; };
    window.addEventListener('blur', clearKeys);

    babylonEngine.runRenderLoop(() => {
      const snap = snapshotRef.current;

      if (!initialAimSet && !snap.moving && snap.balls.length) {
        const cueId = snap.players[snap.turnIndex]?.cueBallId;
        const cue = snap.balls.find(ball => ball.id === cueId);
        if (cue) { controls.aimAngle = Math.atan2(-cue.y, -cue.x); initialAimSet = true; }
      }

      if (!GameControls.ownsFocus(helpOpenRef.current)) { controls.clear(); pendingShot = null; }

      if (pendingShot && !isMyTurn()) pendingShot = null;
      if (pendingShot && performance.now() - pendingShot.at >= 180) { onShoot(pendingShot); pendingShot = null; }
      controls.tick(GameControls.ownsFocus(helpOpenRef.current) && isMyTurn() && !pendingShot);
      if (cameraMode === 'free' && controls.mode === 'camera' && GameControls.ownsFocus(helpOpenRef.current)) moveFreeCamera(freeCamera, controls.held, spec);
      controls.discard();
      for (const ball of snap.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) { mesh.position.set(ball.x, spec.ballRadius, ball.y); if (ball.orientation) mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation); }
      }
      updateTearVisual(tearMesh, snap.tear, performance.now(), tearStarted);

      const myCueBallId = snap.players.find((p) => p.sessionId === mySessionId)?.cueBallId;
      const activeCueBallId = snap.players[snap.turnIndex]?.cueBallId;
      const cueBallForDisplay = snap.balls.find((b) => b.id === (isMyTurn() ? myCueBallId : activeCueBallId));
      const canGuide = canShowInitialGuide({
        currentTurn: snap.turnSessionId === mySessionId && snap.phase === 'playing', stationary: !snap.moving,
        inputAvailable: GameControls.ownsFocus(helpOpenRef.current),
        aimMode: controls.mode === 'aim', normalShot: controls.stroke === 'normal', pendingShot: Boolean(pendingShot),
      });
      updateInitialGuide(aimGuide, canGuide && cueBallForDisplay ? initialTravelGuide(
        cueBallForDisplay, snap.balls, controls.aimAngle, spec,
      ) : null);

      if (isMyTurn() && cueBallForDisplay) {
        cueIndicator.setEnabled(true);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
        positionCue(cueIndicator, cueBallForDisplay.x, cueBallForDisplay.y, controls.aimAngle, controls.spinTop, controls.spinSide, controls.stroke === 'masse' ? 75*Math.PI/180 : 0, spec.ballRadius, stroke, spec);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind' && cueBallForDisplay) {
        updateBehindCamera(behindCamera, cueBallForDisplay.x, cueBallForDisplay.y, controls.aimAngle);
      }

      const turnPlayer = snap.players[snap.turnIndex];
      const mine = turnPlayer?.sessionId === mySessionId;
      onHudUpdate({
        aimHint: contactHint(cueBallForDisplay, snap.balls, controls.aimAngle, controls.spinSide, isMyTurn(), spec),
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
        controlMode: controls.mode,
        inputMode: controls.mode,
        strokeMode: controls.stroke,
        backPenalty: snap.backPenalty,
        cameraMode,
        moving: snap.moving,
        winnerName: snap.winnerIndex !== null ? (snap.players[snap.winnerIndex]?.name ?? null) : null,
        lastOutcome: snap.lastOutcome,
      });

      scene.render();
    });

    const onResize = () => { babylonEngine.resize(); fitTopCamera(topCamera, spec, canvas); };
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
