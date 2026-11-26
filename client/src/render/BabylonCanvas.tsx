import { contactHint, type ContactHint } from './contactHint';
import { CONTROL_KEYS, DEFAULT_POWER, GameControls, releaseBackswing, type StrokeMode } from './gameControls';
import { Quaternion } from '@babylonjs/core';
import { useEffect, useRef } from 'react';
import { TABLE_SPECS } from '../game/tableSpec';
import { canShowInitialGuide } from '../game/initialTravelGuide';
import { simulateAimPreview, AIM_PREVIEW_POWER, type AimPreview } from '../game/aimPreview';
import { ShotFeedbackTracker, type ShotVisual } from '../game/shotFeedback';
import { BilliardsEngine } from '../game/engine';
import type { GameMode, ShotInput, ShotOutcome } from '../game/types';
import { buildTableScene, constrainCueMovement, fitTopCamera, positionCue, projectTablePoint, updateBehindCamera, updateInitialGuide } from './sceneSetup';
import { angleToNearestRed } from '../game/nearestTarget';
import { updateTearVisual, type ClothTear } from './clothTearVisual';
import { focusClothTear } from './clothTearCamera';

export type CameraMode = 'top' | 'behind';

const BREAK_COUNTDOWN_SECONDS = 5;

export interface HudSnapshot {
  aimHint: ContactHint | null;
  cueBallIds: string[];
  showAimPanel: boolean;
  turnRemainingSeconds: number | null;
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
  strokeMode: StrokeMode;
  backPenalty: boolean;
  cameraMode: CameraMode;
  moving: boolean;
  winnerName: string | null;
  lastOutcome: ShotOutcome | null;
  breakCountdown: number | null;
  contactFeedback: ShotVisual | null;
  previewPoint: number;
}

interface Props {
  engine: BilliardsEngine;
  onHudUpdate: (snap: HudSnapshot) => void;
  onRestartRequest: () => void;
  onMasseRoll: (input: ShotInput, shotId: string) => Promise<boolean>;
  onShotError: (message: string | null) => void;
  helpOpen: boolean;
  tearFocus: ClothTear | null;
}

export function BabylonCanvas({ engine, onHudUpdate, onRestartRequest, onMasseRoll, onShotError, helpOpen, tearFocus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helpOpenRef = useRef(helpOpen);
  const tearFocusRef = useRef(tearFocus);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);
  useEffect(() => { tearFocusRef.current = tearFocus; }, [tearFocus]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const spec = TABLE_SPECS[engine.mode];
    const { babylonEngine, scene, ballMeshes, cueIndicator, aimGuide, aimGuideContinuation, objectBallGuide, tearMesh, topCamera, behindCamera } = buildTableScene(
      canvas,
      engine.balls.map((b) => b.id),
      spec,
    );

    let pendingShot: { at: number; input: ShotInput; shotId: string; tear: boolean | null; error: boolean } | null = null;
    // Throttled so the (now physics-simulated) aim preview doesn't recompute
    // every single frame -- only when aim/spin/power actually changed, and
    // not more often than every ~70ms.
    let lastGuide: AimPreview | null = null;
    let lastGuideKey = '';
    let cameraMode: CameraMode = 'top';

    // --- input state ---
    const controls = new GameControls(true);
    let lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
    let activeCueBallId: string | null = null;
    // A player who scores keeps the same cueBallId across their next shot,
    // so comparing cueBallId alone misses the reset on that repeat turn;
    // "moving just stopped" fires on every new shot opportunity instead.
    let previousMoving = engine.moving;
    const tearStarted = {serial:0, at:0};
    fitTopCamera(topCamera, spec, canvas);
    let normalCameraRadius = topCamera.radius;
    let restoringTearCamera = false;
    const feedback = new ShotFeedbackTracker();
    let contactFeedback: ShotVisual | null = null;
    let feedbackUntil = 0;
    let shotCueId = 'white';
    let shotEverScored = false;
    const showFeedback = (visual: ShotVisual | null) => {
      if (visual) { contactFeedback = visual; feedbackUntil = performance.now() + (visual.label ? 1350 : 360); }
    };

    const fireShot = () => {
      if (pendingShot?.error) { void requestTear(pendingShot); return; }
      if (engine.canShoot() && !pendingShot) {
        const input = controls.shotInput();
        pendingShot = {at: input.mode === 'masse' ? Infinity : performance.now(), input, shotId:crypto.randomUUID(), tear:input.mode === 'masse' ? null : false, error:false};
        onShotError(null);
        cameraMode = 'top'; scene.activeCamera = topCamera;
        if (input.mode === 'masse') void requestTear(pendingShot);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (tearFocusRef.current) { e.preventDefault(); return; }
      // The masse-tear retry tap bypasses the charge state machine entirely
      // (it replays an already-decided shot, not a fresh charge) -- handled
      // directly off the raw event, independent of canShoot()/pendingShot.
      if (e.key.toLowerCase() === CONTROL_KEYS.shoot && !e.repeat && pendingShot?.error && GameControls.ownsFocus(helpOpenRef.current)) {
        e.preventDefault();
        void requestTear(pendingShot);
        return;
      }
      const action = controls.keyDown(e, helpOpenRef.current, engine.canShoot() && !pendingShot);
      if (action === 'cycle' && engine.canShoot() && !pendingShot) {
        cameraMode = cameraMode === 'top' ? 'behind' : 'top';
        scene.activeCamera = cameraMode === 'top' ? topCamera : behindCamera;
      }
      if (action === 'restart' && !tearFocusRef.current) onRestartRequest();
    };
    const requestTear = async (shot: NonNullable<typeof pendingShot>) => {
      shot.error = false;
      onShotError(null);
      try {
        const tear = await onMasseRoll(shot.input, shot.shotId);
        if (pendingShot === shot) { shot.tear = tear; shot.at = performance.now(); }
      } catch (error) {
        if (pendingShot === shot) {
          shot.error = true;
          onShotError(`${(error as Error).message} · Space로 같은 샷 다시 시도`);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const canRelease = GameControls.ownsFocus(helpOpenRef.current) && engine.canShoot() && !pendingShot && !tearFocusRef.current;
      if (controls.keyUp(e, canRelease) === 'shoot') fireShot();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const clearKeys = () => { controls.clear(); };
    window.addEventListener('blur', clearKeys);
    const cancelOnUiPointer = (event: PointerEvent) => { if (event.target !== canvas) controls.clear(); };
    window.addEventListener('pointerdown', cancelOnUiPointer, true);

    const PHYSICS_SUBSTEP = 1 / 240;
    let physicsAccumulator = 0;
    // Four-ball's opening roll starts paused for a few seconds so a player who
    // just entered has a moment to read the controls help before it fires.
    let breakCountdown = engine.mode === 'fourball' && engine.isOpeningBreak ? BREAK_COUNTDOWN_SECONDS : 0;

    babylonEngine.runRenderLoop(() => {
      const dt = babylonEngine.getDeltaTime() / 1000;
      if (breakCountdown > 0) breakCountdown = Math.max(0, breakCountdown - dt);

      if (!GameControls.ownsFocus(helpOpenRef.current) || tearFocusRef.current) controls.clear();
      if (engine.moving && controls.charging) controls.cancelCharge();
      const nextCueBallId = engine.getCurrentPlayer().cueBallId;
      const justSettled = previousMoving && !engine.moving;
      previousMoving = engine.moving;
      if ((activeCueBallId !== nextCueBallId || justSettled) && engine.canShoot()) {
        const cue = engine.getBall(nextCueBallId);
        controls.aimAngle = angleToNearestRed({x: cue.pos.x, y: cue.pos.y}, engine.balls.map(b => ({id: b.id, x: b.pos.x, y: b.pos.y})));
        controls.power = DEFAULT_POWER;
        lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
        activeCueBallId = nextCueBallId;
        controls.clear();
        cameraMode = 'top'; scene.activeCamera = topCamera;
      }

      if (pendingShot && pendingShot.tear !== null && performance.now() - pendingShot.at >= 180) {
        feedback.reset();
        shotCueId = engine.getCurrentPlayer().cueBallId;
        shotEverScored = engine.getCurrentPlayer().everScored;
        engine.shoot(pendingShot.input, pendingShot.tear);
        pendingShot = null;
      }
      const previousCue = lastCuePlacement;
      controls.tick(GameControls.ownsFocus(helpOpenRef.current) && engine.canShoot() && !pendingShot && !tearFocusRef.current);
      if (engine.canShoot() && !pendingShot) {
        const active = engine.getBall(engine.getCurrentPlayer().cueBallId);
        const valid = constrainCueMovement(
          {id:active.id,x:active.pos.x,y:active.pos.y,height:active.height},
          engine.balls.map(b => ({id:b.id,x:b.pos.x,y:b.pos.y,height:b.height})),
          previousCue, {angle:controls.aimAngle,top:controls.spinTop,side:controls.spinSide},
          spec.ballRadius, spec, controls.stroke,
        );
        controls.aimAngle = valid.angle; controls.spinTop = valid.top; controls.spinSide = valid.side;
      }
      lastCuePlacement = {angle:controls.aimAngle, top:controls.spinTop, side:controls.spinSide};
      controls.discard();
      if (!engine.canShoot() && cameraMode !== 'top') { cameraMode = 'top'; scene.activeCamera = topCamera; }

      // fixed-step physics
      if (breakCountdown <= 0) {
        physicsAccumulator += Math.min(dt, 0.1);
        let stepsThisFrame = 0;
        let settledShot = false;
        while (physicsAccumulator >= PHYSICS_SUBSTEP && stepsThisFrame < 12) {
          const wasOpening = engine.isOpeningBreak;
          if (engine.step(PHYSICS_SUBSTEP) && !wasOpening) settledShot = true;
          physicsAccumulator -= PHYSICS_SUBSTEP;
          stepsThisFrame += 1;
        }
        const fresh = engine.consumeNewEvents();
        if (!engine.isOpeningBreak && fresh.length) {
          showFeedback(feedback.contact(fresh, engine.mode, shotCueId, engine.backPenalty, shotEverScored));
        }
        if (settledShot) {
          const cue = engine.getBall(shotCueId);
          showFeedback(feedback.final(engine.lastOutcome, {x:cue.pos.x, y:cue.pos.y}));
        }
      }

      // sync meshes
      for (const ball of engine.balls) {
        const mesh = ballMeshes.get(ball.id);
        if (mesh) {
          mesh.position.set(ball.pos.x, ball.radius + ball.height, ball.pos.y);
          mesh.rotationQuaternion = Quaternion.FromArray(ball.orientation);
          // The ball that caused the tear stays put and visible -- it sits
          // exactly over the puncture, which is what hides it during the
          // close-up cutscene. Hiding the ball here would expose the tear.
          mesh.setEnabled(true);
        }
      }
      updateTearVisual(tearMesh, engine.tear, performance.now(), tearStarted);
      restoringTearCamera = focusClothTear(topCamera, tearFocusRef.current, normalCameraRadius, dt, restoringTearCamera);

      const currentPlayer = engine.getCurrentPlayer();
      const cueBall = engine.getBall(currentPlayer.cueBallId);
      const canGuide = canShowInitialGuide({
        currentTurn: engine.winnerIndex === null, stationary: engine.canShoot(),
        inputAvailable: GameControls.ownsFocus(helpOpenRef.current),
        aimMode: true, pendingShot: Boolean(pendingShot),
      });
      if (canGuide) {
        // Recompute on every change, not throttled by wall-clock time: a
        // fixed-interval gate here let the cue's (unthrottled) rendered
        // orientation visibly outrun the guide ribbon during fast aiming,
        // so the translucent bar looked detached from the cue tip for up to
        // one gate interval. The simulation itself is cheap (a few hundred
        // fixed physics steps against a handful of balls), so there is
        // nothing to amortise by delaying it.
        // power is deliberately excluded from the key and from the simulated
        // input: the guide always previews at AIM_PREVIEW_POWER so its reach
        // doesn't shrink while the player is still charging (see aimPreview.ts).
        const key = `${cueBall.id}|${controls.aimAngle.toFixed(4)}|${controls.spinTop.toFixed(3)}|${controls.spinSide.toFixed(3)}|${controls.stroke}|${cueBall.pos.x.toFixed(4)}|${cueBall.pos.y.toFixed(4)}`;
        if (key !== lastGuideKey) {
          lastGuideKey = key;
          lastGuide = simulateAimPreview(cueBall.id, engine.balls, { ...controls.shotInput(), power: AIM_PREVIEW_POWER }, spec);
        }
      } else {
        lastGuide = null;
        lastGuideKey = '';
      }
      updateInitialGuide(aimGuide, aimGuideContinuation, objectBallGuide, canGuide ? lastGuide : null);

      // cue indicator
      if (engine.canShoot() && !tearFocusRef.current) {
        cueIndicator.setEnabled(true);
        const stroke = pendingShot && Number.isFinite(pendingShot.at)
          ? releaseBackswing(pendingShot.input.power, performance.now() - pendingShot.at)
          : controls.chargeBackswing;
        positionCue(cueIndicator, cueBall.pos.x, cueBall.pos.y, controls.aimAngle, controls.spinTop, controls.spinSide, controls.stroke === 'masse' ? 75*Math.PI/180 : 0, spec.ballRadius, stroke, spec, controls.stroke);
      } else {
        cueIndicator.setEnabled(false);
      }

      if (cameraMode === 'behind') {
        updateBehindCamera(behindCamera, cueBall.pos.x, cueBall.pos.y, controls.aimAngle);
      }

      onHudUpdate({
        aimHint: contactHint(lastGuide, canGuide),
        cueBallIds: engine.players.map(p => p.cueBallId),
        showAimPanel: canGuide,
        turnRemainingSeconds: null,
        mode: engine.mode,
        turnName: currentPlayer.config.name,
        playerNames: engine.players.map(p => p.config.name),
        avatarIds: engine.players.map(() => null),
        turnIndex: engine.turnIndex,
        scores: engine.players.map((p, index) => p.score + (index === engine.turnIndex ? feedback.previewPoint : 0)),
        targets: engine.players.map(p => p.config.targetScore),
        finishCushionMins: engine.players.map(p => p.config.finishCushionMin),
        reachedTarget: engine.players.map(p => p.reachedTarget),
        forfeited: engine.players.map(p => p.forfeited),
        liveCushionCount: engine.getLiveCushionCount(),
        power: controls.power,
        spinTop: controls.spinTop,
        spinSide: controls.spinSide,
        elevation: controls.stroke === 'masse' ? 75*Math.PI/180 : 0,
        strokeMode: controls.stroke,
        backPenalty: engine.backPenalty,
        cameraMode,
        moving: engine.moving,
        winnerName: engine.winnerIndex !== null ? engine.players[engine.winnerIndex].config.name : null,
        lastOutcome: engine.lastOutcome,
        breakCountdown: breakCountdown > 0 ? Math.ceil(breakCountdown) : null,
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
  }, [engine]);

  return <canvas ref={canvasRef} className="table-canvas" tabIndex={0} />;
}
