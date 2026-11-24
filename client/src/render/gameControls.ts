import { HeldKeys } from './HeldKeys';

export const CONTROL_KEYS = {
  aimLeft:'arrowleft', aimRight:'arrowright', powerUp:'arrowup', powerDown:'arrowdown',
  tipUp:'w', tipDown:'s', tipLeft:'a', tipRight:'d',
  fine:'shift', shoot:' ', cameraMode:'v', cameraPreset:'c', masse:'m', tipReset:'x', soloRestart:'r',
} as const;
const display = (key:string) => ({arrowleft:'←',arrowright:'→',arrowup:'↑',arrowdown:'↓',shift:'Shift',' ':'Space'} as Record<string,string>)[key] ?? key.toUpperCase();
const pair = (a:string,b:string) => `${display(a)} ${display(b)}`;
/** The help screen imports these labels; handler and labels share CONTROL_KEYS. */
export const CONTROL_MAP = {
  common: [
    {keys: display(CONTROL_KEYS.cameraMode), action: '조준 / 카메라 모드 전환'},
    {keys: display(CONTROL_KEYS.cameraPreset), action: '탑뷰 / 수구 뒤 / 자유 시점'},
    {keys: display(CONTROL_KEYS.masse), action: '마세 켜기 / 끄기 (큐 각도 75°)'},
    {keys: display(CONTROL_KEYS.tipReset), action: '당점 초기화'},
    {keys: '?', action: '조작법 열기 / 닫기'},
  ],
  aim: [
    {keys: pair(CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight), action: '조준 방향'},
    {keys: pair(CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown), action: '파워'},
    {keys: [CONTROL_KEYS.tipUp,CONTROL_KEYS.tipDown,CONTROL_KEYS.tipLeft,CONTROL_KEYS.tipRight].map(display).join(' '), action: '수구 당점: W 위 · S 아래 · A 왼쪽 · D 오른쪽'},
    {keys: `${display(CONTROL_KEYS.fine)} + 방향키 / WASD`, action: '정밀 조절'},
    {keys: display(CONTROL_KEYS.shoot), action: '샷'},
  ],
  camera: [
    {keys: pair(CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight), action: '카메라 회전'},
    {keys: pair(CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown), action: '카메라 높이'},
    {keys: [CONTROL_KEYS.tipUp,CONTROL_KEYS.tipDown,CONTROL_KEYS.tipLeft,CONTROL_KEYS.tipRight].map(display).join(' '), action: '시점 중심 이동'},
    {keys: `${display(CONTROL_KEYS.fine)} + ${pair(CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight)}`, action: '정밀 회전'},
    {keys: `${display(CONTROL_KEYS.fine)} + ${pair(CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown)}`, action: '확대 / 축소'},
  ],
  practice: [{keys:display(CONTROL_KEYS.soloRestart),action:'연습 재시작'}],
} as const;

export type ControlMode = 'aim' | 'camera';
export type StrokeMode = 'normal' | 'masse';
const directional = new Set<string>([CONTROL_KEYS.aimLeft,CONTROL_KEYS.aimRight,CONTROL_KEYS.powerUp,CONTROL_KEYS.powerDown,CONTROL_KEYS.tipUp,CONTROL_KEYS.tipDown,CONTROL_KEYS.tipLeft,CONTROL_KEYS.tipRight]);
export const isDirectionalKey = (key:string) => directional.has(key.toLowerCase());
const gameKeys = new Set<string>([...directional,CONTROL_KEYS.fine,CONTROL_KEYS.shoot,CONTROL_KEYS.cameraPreset,CONTROL_KEYS.cameraMode,CONTROL_KEYS.masse,CONTROL_KEYS.tipReset,CONTROL_KEYS.soloRestart]);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export class GameControls {
  private allowRestart: boolean;
  constructor(allowRestart = false) { this.allowRestart = allowRestart; }
  readonly held = new HeldKeys();
  mode: ControlMode = 'aim';
  stroke: StrokeMode = 'normal';
  aimAngle = -Math.PI / 2;
  power = .55;
  spinTop = 0;
  spinSide = 0;

  static ownsFocus(helpOpen: boolean): boolean {
    if (helpOpen || document.querySelector('[aria-modal="true"]')) return false;
    const active = document.activeElement;
    return !(active instanceof HTMLElement && active.closest('input, textarea, select, button, [contenteditable="true"]'));
  }

  keyDown(event: KeyboardEvent, helpOpen: boolean): 'shoot' | 'cycle' | 'restart' | 'mode' | null {
    if (!GameControls.ownsFocus(helpOpen) || event.ctrlKey || event.metaKey || event.altKey) return null;
    const key = event.key.toLowerCase();
    if (!gameKeys.has(key)) return null;
    if (key.startsWith('arrow') || key === CONTROL_KEYS.shoot) event.preventDefault();
    if (event.repeat) return null;
    if (key === CONTROL_KEYS.cameraMode) { this.mode = this.mode === 'aim' ? 'camera' : 'aim'; this.held.clear(); return 'mode'; }
    if (key === CONTROL_KEYS.cameraPreset) { this.held.clear(); return 'cycle'; }
    if (key === CONTROL_KEYS.masse) { this.stroke = this.stroke === 'normal' ? 'masse' : 'normal'; return null; }
    if (key === CONTROL_KEYS.tipReset) { this.spinTop = 0; this.spinSide = 0; return null; }
    if (key === CONTROL_KEYS.soloRestart) return this.allowRestart ? 'restart' : null;
    if (key === CONTROL_KEYS.shoot && this.mode === 'aim') return 'shoot';
    this.held.add(key);
    return null;
  }

  keyUp(event: KeyboardEvent): void { this.held.delete(event.key.toLowerCase()); }
  clear(): void { this.held.clear(); }

  tick(canAim: boolean): void {
    const fine = this.held.has(CONTROL_KEYS.fine);
    if (canAim && this.mode === 'aim') {
      this.aimAngle += (this.held.seconds(CONTROL_KEYS.aimRight) - this.held.seconds(CONTROL_KEYS.aimLeft)) * (fine ? .012 : .45);
      this.power = clamp(this.power + (this.held.seconds(CONTROL_KEYS.powerUp) - this.held.seconds(CONTROL_KEYS.powerDown)) * (fine ? .055 : .22), .05, 1);
      this.spinTop = clamp(this.spinTop + (this.held.seconds(CONTROL_KEYS.tipUp) - this.held.seconds(CONTROL_KEYS.tipDown)) * (fine ? .075 : .3), -1, 1);
      this.spinSide = clamp(this.spinSide + (this.held.seconds(CONTROL_KEYS.tipRight) - this.held.seconds(CONTROL_KEYS.tipLeft)) * (fine ? .075 : .3), -1, 1);
    }
  }
  discard(): void { this.held.discard(); }
  shotInput() { return {angleRad:this.aimAngle, power:this.power, spinTop:this.spinTop, spinSide:this.spinSide, mode:this.stroke}; }
}
