import { contactHint, type ContactHint } from './contactHint';
import { HeldKeys } from './HeldKeys';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { BilliardsEngine } from '../game/engine';
import type { GameMode, ShotOutcome } from '../game/types';
import { buildTableScene, fitTopCamera, moveFreeCamera, positionCue, resetFreeCamera, updateBehindCamera, updateTearVisual } from './sceneSetup';

export type CameraMode = 'top' | 'behind' | 'free';

export interface HudSnapshot {
  aimHint: ContactHint | null;
  mode: GameMode;
  turnName: string;
  playerNames: string[];
  turnIndex: number;
  scores: number[];
  targets: number[];
  finishCushionMins: number[];
  reachedTarget: boolean[];
  forfeited: boolean[];
  liveCushionCount: number;
  power: number;
  spinTop: number;
  spinSide: number;
  elevation: number;
  cameraMode: CameraMode;
  moving: boolean;
  winnerName: string | null;
  lastOutcome: ShotOutcome | null;
}

interface Props {
  engine: BilliardsEngine;
  onHudUpdate: (snap: HudSnapshot) => void;
  onRestartRequest: () => void;
  helpOpen: boolean;
}

const AIM_SPEED = 0.45; // rad/s coarse
const AIM_SPEED_FINE = 0.012; // rad/s fine
const POWER_SPEED = 0.22; // units/s
const SPIN_SPEED = 0.3; // units/s

export function BabylonCanvas({ engine, onHudUpdate, onRestartRequest, helpOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[engine.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, tearMesh, topCamera, behindCamera, freeCamera } = buildTableScene(
      canvas,
      engine.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; elevation: number } | null = null;
    let cameraMode: CameraMode = 'top';

    // --- input state ---
    const keys = new HeldKeys();
    let aimAngle = -Math.PI / 2; // facing toward +y initially (table "up")
    let initialAimSet = false;
    let power = 0.55;
    let spinTop = 0;
    let spinSide = 0;
    let elevation = 0;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    const onKeyDown = (e: KeyboardEvent) => {
      if (helpOpenRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, button')) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key);
      if (e.key === ' ' && !e.repeat) {
        if (engine.canShoot() && !pendingShot) pendingShot = { at: performance.now(), angleRad: aimAngle, power, spinTop, spinSide, elevation };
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

    const PHYSICS_SUBSTEP = 1 / 240;
    let physicsAccumulator = 0;

    babylonEngine.runRenderLoop(() => {
      const dt = babylonEngine.getDeltaTime() / 1000;

      if (helpOpenRef.current) { keys.clear(); pendingShot = null; }
      if (!initialAimSet && engine.canShoot()) {
        const cue = engine.getBall(engine.getCurrentPlayer().cueBallId);
        aimAngle = Math.atan2(-cue.pos.y, -cue.pos.x);
        initialAimSet = true;
      }

      if (pendingShot && performance.now() - pendingShot.at >= 180) {
        engine.shoot(pendingShot, BilliardsEngine.isDigShot(pendingShot) && Math.random() < .01);
        pendingShot = null;
      }
      if (!helpOpenRef.current && engine.canShoot() && !pendingShot) {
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
        if (mesh) { mesh.position.set(ball.pos.x, ball.radius, ball.pos.y); mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation); }
      }
      updateTearVisual(tearMesh, engine.tear, performance.now(), tearStarted);

      const currentPlayer = engine.getCurrentPlayer();
      const cueBall = engine.getBall(currentPlayer.cueBallId);

      // cue indicator
      if (engine.canShoot()) {
        cueIndicator.setEnabled(true);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
        positionCue(cueIndicator, cueBall.pos.x, cueBall.pos.y, aimAngle, spinTop, spinSide, elevation, spec.ballRadius, stroke);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind') {
        updateBehindCamera(behindCamera, cueBall.pos.x, cueBall.pos.y, aimAngle);
      }

      onHudUpdate({
        aimHint: contactHint({id: cueBall.id, x: cueBall.pos.x, y: cueBall.pos.y}, engine.balls.map(b => ({id:b.id,x:b.pos.x,y:b.pos.y})), aimAngle, spinSide, engine.canShoot(), spec),
        mode: engine.mode,
        turnName: currentPlayer.config.name,
        playerNames: engine.players.map(p => p.config.name),
        turnIndex: engine.turnIndex,
        scores: engine.players.map(p => p.score),
        targets: engine.players.map(p => p.config.targetScore),
        finishCushionMins: engine.players.map(p => p.config.finishCushionMin),
        reachedTarget: engine.players.map(p => p.reachedTarget),
        forfeited: engine.players.map(p => p.forfeited),
        liveCushionCount: engine.getLiveCushionCount(),
        power,
        spinTop,
        spinSide,
        elevation,
        cameraMode,
        moving: engine.moving,
        winnerName: engine.winnerIndex !== null ? engine.players[engine.winnerIndex].config.name : null,
        lastOutcome: engine.lastOutcome,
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
  }, [engine]);

  return <canvas ref={canvasRef} className="table-canvas" tabIndex={0} />;
}
