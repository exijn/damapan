import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { BALL_RADIUS } from '../game/constants';
import { BilliardsEngine } from '../game/engine';
import type { GameMode, ShotOutcome } from '../game/types';
import { buildTableScene, CUE_INDICATOR_LENGTH, updateBehindCamera } from './sceneSetup';

export type CameraMode = 'top' | 'behind';

export interface HudSnapshot {
  mode: GameMode;
  turnName: string;
  playerNames: [string, string];
  turnIndex: 0 | 1;
  scores: [number, number];
  targets: [number, number];
  finishCushionMins: [number, number];
  reachedTarget: [boolean, boolean];
  liveCushionCount: number;
  power: number;
  spinTop: number;
  spinSide: number;
  cameraMode: CameraMode;
  moving: boolean;
  winnerName: string | null;
  lastOutcome: ShotOutcome | null;
}

interface Props {
  engine: BilliardsEngine;
  onHudUpdate: (snap: HudSnapshot) => void;
  onRestartRequest: () => void;
}

const AIM_SPEED = 0.45; // rad/s coarse
const AIM_SPEED_FINE = 0.035; // rad/s fine
const POWER_SPEED = 0.22; // units/s
const SPIN_SPEED = 0.3; // units/s

export function BabylonCanvas({ engine, onHudUpdate, onRestartRequest }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { babylonEngine, scene, ballMeshes, cueIndicator, topCamera, behindCamera } = buildTableScene(
      canvas,
      engine.balls.map((b) => b.id),
    );

    let cameraMode: CameraMode = 'top';

    // --- input state ---
    const keys = new Set<string>();
    let aimAngle = -Math.PI / 2; // facing toward +y initially (table "up")
    let power = 0.55;
    let spinTop = 0;
    let spinSide = 0;

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key);
      if (e.key === ' ' && !e.repeat) {
        if (engine.canShoot()) {
          engine.shoot({ angleRad: aimAngle, power, spinTop, spinSide });
        }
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

    const PHYSICS_SUBSTEP = 1 / 240;
    let physicsAccumulator = 0;

    babylonEngine.runRenderLoop(() => {
      const dt = babylonEngine.getDeltaTime() / 1000;

      if (engine.canShoot()) {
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

      // fixed-step physics
      physicsAccumulator += dt;
      let stepsThisFrame = 0;
      while (physicsAccumulator >= PHYSICS_SUBSTEP && stepsThisFrame < 12) {
        engine.step(PHYSICS_SUBSTEP);
        physicsAccumulator -= PHYSICS_SUBSTEP;
        stepsThisFrame += 1;
      }

      // sync meshes
      for (const ball of engine.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) { mesh.position.set(ball.pos.x, BALL_RADIUS, ball.pos.y); mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation); }
      }

      const currentPlayer = engine.getCurrentPlayer();
      const cueBall = engine.getBall(currentPlayer.cueBallId);

      // cue indicator
      if (engine.canShoot()) {
        cueIndicator.setEnabled(true);
        const dirX = Math.cos(aimAngle);
        const dirY = Math.sin(aimAngle);
        const offset = BALL_RADIUS + CUE_INDICATOR_LENGTH / 2 + 0.01;
        cueIndicator.position.set(
          cueBall.pos.x - dirX * offset,
          BALL_RADIUS,
          cueBall.pos.y - dirY * offset,
        );
        cueIndicator.rotation.y = -aimAngle;
        cueIndicator.rotation.z = Math.PI / 2;
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind') {
        updateBehindCamera(behindCamera, cueBall.pos.x, cueBall.pos.y, aimAngle);
      }

      onHudUpdate({
        mode: engine.mode,
        turnName: currentPlayer.config.name,
        playerNames: [engine.players[0].config.name, engine.players[1].config.name],
        turnIndex: engine.turnIndex,
        scores: [engine.players[0].score, engine.players[1].score],
        targets: [engine.players[0].config.targetScore, engine.players[1].config.targetScore],
        finishCushionMins: [engine.players[0].config.finishCushionMin, engine.players[1].config.finishCushionMin],
        reachedTarget: [engine.players[0].reachedTarget, engine.players[1].reachedTarget],
        liveCushionCount: engine.getLiveCushionCount(),
        power,
        spinTop,
        spinSide,
        cameraMode,
        moving: engine.moving,
        winnerName: engine.winnerIndex !== null ? engine.players[engine.winnerIndex].config.name : null,
        lastOutcome: engine.lastOutcome,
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
  }, [engine]);

  return <canvas ref={canvasRef} className="table-canvas" tabIndex={0} />;
}
