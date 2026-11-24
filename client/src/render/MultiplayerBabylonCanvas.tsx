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
const AIM_SPEED_FINE = 0.035;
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

    let cameraMode: CameraMode = 'top';

    const keys = new Set<string>();
    let aimAngle = -Math.PI / 2;
    let power = 0.55;
    let spinTop = 0;
    let spinSide = 0;

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const isMyTurn = () => {
      const s = snapshotRef.current;
      return s.phase === 'playing' && !s.moving && s.turnSessionId === mySessionId;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key);
      if (e.key === ' ' && !e.repeat) {
        if (isMyTurn()) onShoot({ angleRad: aimAngle, power, spinTop, spinSide });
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
      const dt = babylonEngine.getDeltaTime() / 1000;
      const snap = snapshotRef.current;

      if (isMyTurn()) {
        const fine = keys.has('Shift');
        const aimSpeed = fine ? AIM_SPEED_FINE : AIM_SPEED;
        if (keys.has('ArrowLeft')) aimAngle -= aimSpeed * dt;
        if (keys.has('ArrowRight')) aimAngle += aimSpeed * dt;
        if (keys.has('ArrowUp')) power = clamp(power + POWER_SPEED * dt, 0.05, 1);
        if (keys.has('ArrowDown')) power = clamp(power - POWER_SPEED * dt, 0.05, 1);
        if (keys.has('w') || keys.has('W')) spinTop = clamp(spinTop + SPIN_SPEED * dt, -1, 1);
        if (keys.has('s') || keys.has('S')) spinTop = clamp(spinTop - SPIN_SPEED * dt, -1, 1);
        if (keys.has('d') || keys.has('D')) spinSide = clamp(spinSide + SPIN_SPEED * dt, -1, 1);
        if (keys.has('a') || keys.has('A')) spinSide = clamp(spinSide - SPIN_SPEED * dt, -1, 1);
      }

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
        const offset = BALL_RADIUS + CUE_INDICATOR_LENGTH / 2 + 0.01;
        cueIndicator.position.set(cueBallForDisplay.x - dirX * offset, BALL_RADIUS, cueBallForDisplay.y - dirY * offset);
        cueIndicator.rotation.y = -aimAngle;
        cueIndicator.rotation.z = Math.PI / 2;
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind' && cueBallForDisplay) {
        updateBehindCamera(behindCamera, cueBallForDisplay.x, cueBallForDisplay.y, aimAngle);
      }

      const turnPlayer = snap.players[snap.turnIndex];
      const mine = turnPlayer?.sessionId === mySessionId;
      onHudUpdate({
        mode: snap.mode,
        turnName: turnPlayer ? `${turnPlayer.name}${mine ? ' (나)' : ' (상대)'}` : '',
        turnIndex: snap.turnIndex,
        playerNames: [snap.players[0]?.name ?? 'P1', snap.players[1]?.name ?? 'P2'],
        scores: [snap.players[0]?.score ?? 0, snap.players[1]?.score ?? 0],
        targets: [snap.players[0]?.targetScore ?? 0, snap.players[1]?.targetScore ?? 0],
        finishCushionMins: [snap.players[0]?.finishCushionMin ?? 0, snap.players[1]?.finishCushionMin ?? 0],
        reachedTarget: [snap.players[0]?.reachedTarget ?? false, snap.players[1]?.reachedTarget ?? false],
        liveCushionCount: snap.liveCushionCount,
        power,
        spinTop,
        spinSide,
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
