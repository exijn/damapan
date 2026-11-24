import { contactHint } from './contactHint';
import { HeldKeys } from './HeldKeys';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import type { ShotInput } from '../game/types';
import type { RoomSnapshot } from '../net/types';
import type { CameraMode, HudSnapshot } from './BabylonCanvas';
import { buildTableScene, fitTopCamera, moveFreeCamera, positionCue, resetFreeCamera, updateBehindCamera, updateTearVisual } from './sceneSetup';

interface Props {
  snapshot: RoomSnapshot;
  mySessionId: string | null;
  onShoot: (input: ShotInput) => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  onRestartRequest: () => void;
  helpOpen: boolean;
}

const AIM_SPEED = 0.45;
const AIM_SPEED_FINE = 0.012;
const POWER_SPEED = 0.22;
const SPIN_SPEED = 0.3;

export function MultiplayerBabylonCanvas({ snapshot, mySessionId, onShoot, onHudUpdate, onRestartRequest, helpOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);
  const snapshotRef = useRef(snapshot);
  useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[snapshot.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, tearMesh, topCamera, behindCamera, freeCamera } = buildTableScene(
      canvas,
      snapshotRef.current.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; elevation: number } | null = null;
    let cameraMode: CameraMode = 'top';

    const keys = new HeldKeys();
    let aimAngle = -Math.PI / 2;
    let initialAimSet = false;
    let power = 0.55;
    let spinTop = 0;
    let spinSide = 0;
    let elevation = 0;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const isMyTurn = () => {
      const s = snapshotRef.current;
      return s.phase === 'playing' && !s.moving && s.turnSessionId === mySessionId;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (helpOpenRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, button')) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key);
      if (e.key === ' ' && !e.repeat) {
        if (isMyTurn() && !pendingShot) pendingShot = { at: performance.now(), angleRad: aimAngle, power, spinTop, spinSide, elevation };
      }
      if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
        cameraMode = cameraMode === 'top' ? 'behind' : cameraMode === 'behind' ? 'free' : 'top';
        topCamera.detachControl(); freeCamera.detachControl();
        if (cameraMode === 'top') {
          scene.activeCamera = topCamera;
          topCamera.attachControl(canvas, true);
        } else if (cameraMode === 'behind') {
          scene.activeCamera = behindCamera;
        } else {
          scene.activeCamera = freeCamera;
          freeCamera.attachControl(canvas, true);
        }
      }
      if (e.key.toLowerCase() === 'v' && !e.repeat) resetFreeCamera(freeCamera, spec);
      if ((e.key === 'x' || e.key === 'X') && !e.repeat) {
        spinTop = 0;
        spinSide = 0;
      }
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        onRestartRequest();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => keys.clear();
    window.addEventListener('blur', clearKeys);

    babylonEngine.runRenderLoop(() => {
      const snap = snapshotRef.current;

      if (!initialAimSet && !snap.moving && snap.balls.length) {
        const cueId = snap.players[snap.turnIndex]?.cueBallId;
        const cue = snap.balls.find(ball => ball.id === cueId);
        if (cue) { aimAngle = Math.atan2(-cue.y, -cue.x); initialAimSet = true; }
      }

      if (helpOpenRef.current) { keys.clear(); pendingShot = null; }

      if (pendingShot && !isMyTurn()) pendingShot = null;
      if (pendingShot && performance.now() - pendingShot.at >= 180) { onShoot(pendingShot); pendingShot = null; }
      if (!helpOpenRef.current && isMyTurn() && !pendingShot) {
        const fine = keys.has('Shift') || keys.seconds('Shift') > 0;
        const aimSpeed = fine ? AIM_SPEED_FINE : AIM_SPEED;
        aimAngle -= aimSpeed * keys.seconds('ArrowLeft');
        aimAngle += aimSpeed * keys.seconds('ArrowRight');
        power = clamp(power + POWER_SPEED * keys.seconds('ArrowUp'), 0.05, 1);
        power = clamp(power - POWER_SPEED * keys.seconds('ArrowDown'), 0.05, 1);
        spinTop = clamp(spinTop + SPIN_SPEED * (keys.seconds('w') + keys.seconds('W')), -1, 1);
        spinTop = clamp(spinTop - SPIN_SPEED * (keys.seconds('s') + keys.seconds('S')), -1, 1);
        spinSide = clamp(spinSide + SPIN_SPEED * (keys.seconds('d') + keys.seconds('D')), -1, 1);
        spinSide = clamp(spinSide - SPIN_SPEED * (keys.seconds('a') + keys.seconds('A')), -1, 1);
        elevation = clamp(elevation + 0.25 * (keys.seconds('e') + keys.seconds('E')) - 0.25 * (keys.seconds('q') + keys.seconds('Q')), 0, 0.35);
      }

      if (cameraMode === 'free' && !helpOpenRef.current) moveFreeCamera(freeCamera, keys, spec);
      keys.discard();
      for (const ball of snap.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) { mesh.position.set(ball.x, spec.ballRadius, ball.y); if (ball.orientation) mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation); }
      }
      updateTearVisual(tearMesh, snap.tear, performance.now(), tearStarted);

      const myCueBallId = snap.players.find((p) => p.sessionId === mySessionId)?.cueBallId;
      const activeCueBallId = snap.players[snap.turnIndex]?.cueBallId;
      const cueBallForDisplay = snap.balls.find((b) => b.id === (isMyTurn() ? myCueBallId : activeCueBallId));

      if (isMyTurn() && cueBallForDisplay) {
        cueIndicator.setEnabled(true);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
        positionCue(cueIndicator, cueBallForDisplay.x, cueBallForDisplay.y, aimAngle, spinTop, spinSide, elevation, spec.ballRadius, stroke);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind' && cueBallForDisplay) {
        updateBehindCamera(behindCamera, cueBallForDisplay.x, cueBallForDisplay.y, aimAngle);
      }

      const turnPlayer = snap.players[snap.turnIndex];
      const mine = turnPlayer?.sessionId === mySessionId;
      onHudUpdate({
        aimHint: contactHint(cueBallForDisplay, snap.balls, aimAngle, spinSide, isMyTurn(), spec),
        mode: snap.mode,
        turnName: turnPlayer ? `${turnPlayer.name}${mine ? ' (나)' : ' (상대)'}` : '',
        turnIndex: snap.turnIndex,
        playerNames: snap.players.map(p => p.name),
        scores: snap.players.map(p => p.score),
        targets: snap.players.map(p => p.targetScore),
        finishCushionMins: snap.players.map(p => p.finishCushionMin),
        reachedTarget: snap.players.map(p => p.reachedTarget),
        forfeited: snap.players.map(p => p.forfeited),
        liveCushionCount: snap.liveCushionCount,
        power,
        spinTop,
        spinSide,
        elevation,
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
