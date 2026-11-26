import { HeldKeys } from './HeldKeys';

export const CONTROL_KEYS = {
  aimLeft:'arrowleft', aimRight:'arrowright', powerUp:'arrowup', powerDown:'arrowdown',
  tipUp:'w', tipDown:'s', tipLeft:'a', tipRight:'d',
  fine:'shift', shoot:' ', cameraPreset:'c', masse:'m', tipReset:'x', soloRestart:'r',
} as const;
const display = (key:string) => ({arrowleft:'←',arrowright:'→',arrowup:'↑',arrowdown:'↓',shift:'Shift',' ':'Space'} as Record<string,string>)[key] ?? key.toUpperCase();
const pair = (a:string,b:string) => `${display(a)} ${display(b)}`;
/** The help screen imports these labels; handler and labels share CONTROL_KEYS. */
export const CONTROL_MAP = {
  common: [
    {keys: display(CONTROL_KEYS.cameraPreset), action: '내 차례에 탑뷰 / 수구 뒤 전환'},
    {keys: display(CONTROL_KEYS.masse), action: '마세 켜기 / 끄기 (큐 각도 75°)'},
    {keys: display(CONTROL_KEYS.tipReset), action: '당점 초기화'},
    {keys: '?', action: '조작법 열기 / 닫기'},
  ],
  aim: [
    {keys: pair(CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight), action: '조준 방향'},
    {keys: pair(CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown), action: '파워'},
    {keys: [CONTROL_KEYS.tipUp,CONTROL_KEYS.tipDown,CONTROL_KEYS.tipLeft,CONTROL_KEYS.tipRight].map(display).join(' '), action: '당점: 일반은 큐 방향 기준 · 마세는 탑뷰의 테이블 상하좌우 기준'},
    {keys: `${display(CONTROL_KEYS.fine)} + 방향키 / WASD`, action: '정밀 조절'},
    {keys: display(CONTROL_KEYS.shoot), action: '샷'},
  ],
  practice: [{keys:display(CONTROL_KEYS.soloRestart),action:'연습 재시작'}],
} as const;

export type StrokeMode = 'normal' | 'masse';
const directional = new Set<string>([CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight,CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown,CONTROL_KEYS.tipUp,CONTROL_KEYS.tipDown,CONTROL_KEYS.tipLeft,CONTROL_KEYS.tipRight]);
const gameKeys = new Set<string>([...directional,CONTROL_KEYS.fine,CONTROL_KEYS.shoot,CONTROL_KEYS.cameraPreset,CONTROL_KEYS.masse,CONTROL_KEYS.tipReset,CONTROL_KEYS.soloRestart]);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
/** Power gauge resets to this on every new turn (including repeat turns);
 * it is also the initial value before anyone has charged a shot. */
export const DEFAULT_POWER = .55;
/** Max visual backswing distance (metres) positionCue's `stroke` param
 * accepts, shared by both the charge pull-back and the post-release
 * follow-through animation so the two visually match up at release. */
export const MAX_BACKSWING = .08;

/** Keep the charged cue at its held position, then drive it into contact once. */
export function releaseBackswing(power: number, elapsedMs: number): number {
  const held = clamp((power - .05) / .95, 0, 1) * MAX_BACKSWING;
  const t = clamp(elapsedMs / 180, 0, 1);
  if (t < .12) return held;
  const forward = (t - .12) / .88;
  return held * (1 - forward * forward * (3 - 2 * forward));
}

export class GameControls {
  private allowRestart: boolean;
  constructor(allowRestart = false) { this.allowRestart = allowRestart; }
  readonly held = new HeldKeys();
  stroke: StrokeMode = 'normal';
  aimAngle = -Math.PI / 2;
  power = DEFAULT_POWER;
  /** True from a Space keydown that was allowed to start a charge until it
   * either fires (keyUp) or is cancelled (cancelCharge/clear). While true,
   * `power` climbs every tick; callers drive the power gauge and the cue's
   * visual pull-back directly off `power`/`charging` -- no separate signal. */
  charging = false;
  private chargeBasePower = DEFAULT_POWER;
  private contact = { normal: { top: 0, side: 0 }, masse: { top: 0, side: 0 } };
  private masseSelected = false;
  get spinTop(): number { return this.contact[this.stroke].top; }
  set spinTop(value: number) { this.contact[this.stroke].top = value; }
  get spinSide(): number { return this.contact[this.stroke].side; }
  set spinSide(value: number) { this.contact[this.stroke].side = value; }

  static ownsFocus(helpOpen: boolean): boolean {
    if (helpOpen || document.querySelector('[aria-modal="true"]')) return false;
    const active = document.activeElement;
    return !(active instanceof HTMLElement && active.closest('input, textarea, select, button, [contenteditable="true"]'));
  }

  /** `canShootNow` is the caller's current is-my-turn/no-shot-pending check
   * (re-evaluated fresh by the caller on every call, never cached) -- Space
   * only begins a charge when it is true. This is the actual disable, not
   * just a later no-op: a charge never starts at all while it's someone
   * else's turn, so there is nothing to withhold from the server later. */
  keyDown(event: KeyboardEvent, helpOpen: boolean, canShootNow = true): 'cycle' | 'restart' | null {
    if (!GameControls.ownsFocus(helpOpen) || event.ctrlKey || event.metaKey || event.altKey) return null;
    const key = event.key.toLowerCase();
    if (!gameKeys.has(key)) return null;
    if (key.startsWith('arrow') || key === CONTROL_KEYS.shoot) event.preventDefault();
    // Browsers re-fire keydown (event.repeat=true) for the whole duration of
    // a held key -- without this guard every repeat would re-run the
    // charge-start/masse-toggle/etc. branches below.
    if (event.repeat) return null;
    if (key === CONTROL_KEYS.cameraPreset) { this.held.clear(); return 'cycle'; }
    if (key === CONTROL_KEYS.masse) {
      if (this.stroke === 'normal' && !this.masseSelected) {
        // The first switch keeps the marker's W/S/A/D coordinates. From then
        // on, each frame remembers its own point; aim changes never rotate it.
        this.contact.masse = { ...this.contact.normal };
        this.masseSelected = true;
      }
      this.stroke = this.stroke === 'normal' ? 'masse' : 'normal';
      return null;
    }
    if (key === CONTROL_KEYS.tipReset) { this.spinTop = 0; this.spinSide = 0; return null; }
    if (key === CONTROL_KEYS.soloRestart) return this.allowRestart ? 'restart' : null;
    if (key === CONTROL_KEYS.shoot) {
      if (canShootNow && !this.charging) { this.charging = true; this.chargeBasePower = this.power; this.held.add(key); }
      return null;
    }
    this.held.add(key);
    return null;
  }

  /** Fires exactly once per completed charge: returns 'shoot' only on the
   * keyup that ends a charge Space actually started. A charge that was
   * cancelled first (cancelCharge/clear) is no longer `charging`, so the
   * matching keyup is a no-op here -- it can never fire. */
  keyUp(event: KeyboardEvent): 'shoot' | null {
    const key = event.key.toLowerCase();
    this.held.delete(key);
    if (key === CONTROL_KEYS.shoot && this.charging) {
      this.charging = false;
      return 'shoot';
    }
    return null;
  }

  /** Abandon an in-progress charge without firing: restores the pre-charge
   * power. Safe to call whether or not a charge is in progress. Callers
   * invoke this on blur, modal open, losing the turn, or motion starting. */
  cancelCharge(): void {
    if (!this.charging) return;
    this.charging = false;
    this.power = this.chargeBasePower;
    this.held.delete(CONTROL_KEYS.shoot);
  }

  clear(): void { this.held.clear(); this.cancelCharge(); }

  /** `canAim` gates angle + power (full control, active shooter only).
   * `canAdjustTip` gates spin/english only and defaults to `canAim`, but a
   * caller may pass it separately so an off-turn viewer can still dial in
   * their own tip/spin while aim, power and shooting stay fully inert. */
  tick(canAim: boolean, canAdjustTip: boolean = canAim): void {
    const fine = this.held.has(CONTROL_KEYS.fine);
    if (canAim) {
      this.aimAngle += (this.held.seconds(CONTROL_KEYS.aimRight) - this.held.seconds(CONTROL_KEYS.aimLeft)) * (fine ? .012 : .45);
      if (this.charging) {
        this.power = clamp(this.power + this.held.seconds(CONTROL_KEYS.shoot) * (fine ? .055 : .22), .05, 1);
      } else {
        this.power = clamp(this.power + (this.held.seconds(CONTROL_KEYS.powerUp) - this.held.seconds(CONTROL_KEYS.powerDown)) * (fine ? .055 : .22), .05, 1);
      }
    }
    if (canAdjustTip) {
      this.spinTop = clamp(this.spinTop + (this.held.seconds(CONTROL_KEYS.tipUp) - this.held.seconds(CONTROL_KEYS.tipDown)) * (fine ? .075 : .3), -1, 1);
      this.spinSide = clamp(this.spinSide + (this.held.seconds(CONTROL_KEYS.tipRight) - this.held.seconds(CONTROL_KEYS.tipLeft)) * (fine ? .075 : .3), -1, 1);
    }
  }
  discard(): void { this.held.discard(); }
  shotInput() { return {angleRad:this.aimAngle, power:this.power, spinTop:this.spinTop, spinSide:this.spinSide, mode:this.stroke}; }
  /** 0..1 fraction of the visual backswing to show right now: charging ramps
   * it in from the power gauge, a fired shot's forward-stroke animation
   * (computed by the caller) takes over once `charging` goes false. */
  get chargeBackswing(): number {
    return this.charging ? clamp((this.power - .05) / .95, 0, 1) * MAX_BACKSWING : 0;
  }
}
