import { contactHint, type ContactHint } from './contactHint';
import { GameControls, isDirectionalKey, type ControlMode, type StrokeMode } from './gameControls';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { canShowInitialGuide, initialTravelGuide } from '../game/initialTravelGuide';
import { BilliardsEngine } from '../game/engine';
import type { GameMode, ShotOutcome } from '../game/types';
import { buildTableScene, fitTopCamera, moveFreeCamera, positionCue, resetFreeCamera, updateBehindCamera, updateInitialGuide, updateTearVisual } from './sceneSetup';

export type CameraMode = 'top' | 'behind' | 'free';

export interface HudSnapshot {
  aimHint: ContactHint | null;
  mode: GameMode;
  turnName: string;
  playerNames: string[];
  avatarIds: Array<string | null>;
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
  controlMode: ControlMode;
  inputMode: ControlMode;
  strokeMode: StrokeMode;
  backPenalty: boolean;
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

export function BabylonCanvas({ engine, onHudUpdate, onRestartRequest, helpOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[engine.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, aimGuide, tearMesh, topCamera, behindCamera, freeCamera } = buildTableScene(
      canvas,
      engine.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; angleRad: number; power: number; spinTop: number; spinSide: number; mode: StrokeMode } | null = null;
    let cameraMode: CameraMode = 'top';

    // --- input state ---
    const controls = new GameControls(true);
    let initialAimSet = false;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);

    const onKeyDown = (e: KeyboardEvent) => {
      const action = controls.keyDown(e, helpOpenRef.current);
      if (action === 'shoot') {
        if (engine.canShoot() && !pendingShot) pendingShot = { at: performance.now(), ...controls.shotInput() };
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
      if (action === 'restart') onRestartRequest();
    };
    const onKeyUp = (e: KeyboardEvent) => controls.keyUp(e);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => { controls.clear(); pendingShot = null; };
    window.addEventListener('blur', clearKeys);

    const PHYSICS_SUBSTEP = 1 / 240;
    let physicsAccumulator = 0;

    babylonEngine.runRenderLoop(() => {
      const dt = babylonEngine.getDeltaTime() / 1000;

      if (!GameControls.ownsFocus(helpOpenRef.current)) { controls.clear(); pendingShot = null; }
      if (!initialAimSet && engine.canShoot()) {
        const cue = engine.getBall(engine.getCurrentPlayer().cueBallId);
        controls.aimAngle = Math.atan2(-cue.pos.y, -cue.pos.x);
        initialAimSet = true;
      }

      if (pendingShot && performance.now() - pendingShot.at >= 180) {
        engine.shoot(pendingShot, BilliardsEngine.isDigShot(pendingShot) && Math.random() < .01);
        pendingShot = null;
      }
      controls.tick(GameControls.ownsFocus(helpOpenRef.current) && engine.canShoot() && !pendingShot);
      if (cameraMode === 'free' && controls.mode === 'camera' && GameControls.ownsFocus(helpOpenRef.current)) moveFreeCamera(freeCamera, controls.held, spec);
      controls.discard();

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
      const canGuide = canShowInitialGuide({
        currentTurn: engine.winnerIndex === null, stationary: engine.canShoot(),
        inputAvailable: GameControls.ownsFocus(helpOpenRef.current),
        aimMode: controls.mode === 'aim', normalShot: controls.stroke === 'normal', pendingShot: Boolean(pendingShot),
      });
      updateInitialGuide(aimGuide, canGuide ? initialTravelGuide(
        {id: cueBall.id, x: cueBall.pos.x, y: cueBall.pos.y},
        engine.balls.map(b => ({id: b.id, x: b.pos.x, y: b.pos.y})), controls.aimAngle, spec,
      ) : null);

      // cue indicator
      if (engine.canShoot()) {
        cueIndicator.setEnabled(true);
        const progress = pendingShot ? Math.min(1, (performance.now() - pendingShot.at) / 180) : 0;
        const stroke = pendingShot ? (progress < .42 ? progress/.42*.08 : (1-progress)/.58*.08) : 0;
        positionCue(cueIndicator, cueBall.pos.x, cueBall.pos.y, controls.aimAngle, controls.spinTop, controls.spinSide, controls.stroke === 'masse' ? 75*Math.PI/180 : 0, spec.ballRadius, stroke, spec);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind') {
        updateBehindCamera(behindCamera, cueBall.pos.x, cueBall.pos.y, controls.aimAngle);
      }

      onHudUpdate({
        aimHint: contactHint({id: cueBall.id, x: cueBall.pos.x, y: cueBall.pos.y}, engine.balls.map(b => ({id:b.id,x:b.pos.x,y:b.pos.y})), controls.aimAngle, controls.spinSide, engine.canShoot(), spec),
        mode: engine.mode,
        turnName: currentPlayer.config.name,
        playerNames: engine.players.map(p => p.config.name),
        avatarIds: engine.players.map(() => null),
        turnIndex: engine.turnIndex,
        scores: engine.players.map(p => p.score),
        targets: engine.players.map(p => p.config.targetScore),
        finishCushionMins: engine.players.map(p => p.config.finishCushionMin),
        reachedTarget: engine.players.map(p => p.reachedTarget),
        forfeited: engine.players.map(p => p.forfeited),
        liveCushionCount: engine.getLiveCushionCount(),
        power: controls.power,
        spinTop: controls.spinTop,
        spinSide: controls.spinSide,
        elevation: controls.stroke === 'masse' ? 75*Math.PI/180 : 0,
        controlMode: controls.mode,
        inputMode: controls.mode,
        strokeMode: controls.stroke,
        backPenalty: engine.backPenalty,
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
