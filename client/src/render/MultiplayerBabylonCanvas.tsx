import { contactHint } from './contactHint';
import { HeldKeys } from './HeldKeys';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { BALL_RADIUS } from '../game/constants';
import type { ShotInput } from '../game/types';
import type { RoomSnapshot } from '../net/types';
import type { CameraMode, HudSnapshot } from './BabylonCanvas';
import { buildTableScene, CUE_INDICATOR_LENGTH, updateBehindCamera } from './sceneSetup';

interface Props {
  snapshot: RoomSnapshot;
  mySessionId: string | null;
  onShoot: (input: ShotInput) => void;
  onHudUpdate: (snap: HudSnapshot) => void;
  onRestartRequest: () => void;
}

const AIM_SPEED = 0.45;
const AIM_SPEED_FINE = 0.012;
const POWER_SPEED = 0.22;
const SPIN_SPEED = 0.3;

export function MultiplayerBabylonCanvas({ snapshot, mySessionId, onShoot, onHudUpdate, onRestartRequest }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { babylonEngine, scene, ballMeshes, cueIndicator, topCamera, behindCamera } = buildTableScene(
      canvas,
      snapshotRef.current.balls.map((b) => b.id),
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; elevation: number } | null = null;
    let cameraMode: CameraMode = 'top';

    const keys = new HeldKeys();
    let aimAngle = -Math.PI / 2;
    let power = 0.55;
    let spinTop = 0;
    let spinSide = 0;
    let elevation = 0;

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const isMyTurn = () => {
      const s = snapshotRef.current;
      return s.phase === 'playing' && !s.moving && s.turnSessionId === mySessionId;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, button')) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key);
      if (e.key === ' ' && !e.repeat) {
        if (isMyTurn() && !pendingShot) pendingShot = { at: performance.now(), angleRad: aimAngle, power, spinTop, spinSide, elevation };
      }
      if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
        cameraMode = cameraMode === 'top' ? 'behind' : 'top';
        if (cameraMode === 'top') {
          scene.activeCamera = topCamera;
          topCamera.attachControl(canvas, true);
        } else {
          topCamera.detachControl();
          scene.activeCamera = behindCamera;
        }
      }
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

      if (pendingShot && !isMyTurn()) pendingShot = null;
      if (pendingShot && performance.now() - pendingShot.at >= 180) { onShoot(pendingShot); pendingShot = null; }
      if (isMyTurn() && !pendingShot) {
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

      keys.discard();
      for (const ball of snap.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) { mesh.position.set(ball.x, BALL_RADIUS, ball.y); if (ball.orientation) mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation); }
      }

      const myCueBallId = snap.players.find((p) => p.sessionId === mySessionId)?.cueBallId;
      const activeCueBallId = snap.players[snap.turnIndex]?.cueBallId;
      const cueBallForDisplay = snap.balls.find((b) => b.id === (isMyTurn() ? myCueBallId : activeCueBallId));

      if (isMyTurn() && cueBallForDisplay) {
        cueIndicator.setEnabled(true);
        const dirX = Math.cos(aimAngle);
        const dirY = Math.sin(aimAngle);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
        const offset = BALL_RADIUS + CUE_INDICATOR_LENGTH / 2 + 0.01 + stroke;
        cueIndicator.position.set(cueBallForDisplay.x - dirX * offset - dirY * spinSide * BALL_RADIUS * .35, BALL_RADIUS + spinTop*BALL_RADIUS*.35 + CUE_INDICATOR_LENGTH*Math.sin(elevation)/2, cueBallForDisplay.y - dirY * offset + dirX * spinSide * BALL_RADIUS * .35);
        cueIndicator.rotation.y = -aimAngle;
        cueIndicator.rotation.z = Math.PI / 2 - elevation;
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind' && cueBallForDisplay) {
        updateBehindCamera(behindCamera, cueBallForDisplay.x, cueBallForDisplay.y, aimAngle);
      }

      const turnPlayer = snap.players[snap.turnIndex];
      const mine = turnPlayer?.sessionId === mySessionId;
      onHudUpdate({
        aimHint: contactHint(cueBallForDisplay, snap.balls, aimAngle, spinSide, isMyTurn()),
        mode: snap.mode,
        turnName: turnPlayer ? `${turnPlayer.name}${mine ? ' (나)' : ' (상대)'}` : '',
        turnIndex: snap.turnIndex,
        playerNames: snap.players.map(p => p.name),
        scores: snap.players.map(p => p.score),
        targets: snap.players.map(p => p.targetScore),
        finishCushionMins: snap.players.map(p => p.finishCushionMin),
        reachedTarget: snap.players.map(p => p.reachedTarget),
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

    const onResize = () => babylonEngine.resize();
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
