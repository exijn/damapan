import { HeldKeys } from './HeldKeys';

/** The help screen imports these labels so its instructions track the handler. */
export const CONTROL_MAP = {
  common: [
    {keys: 'V', action: '조준 / 카메라 모드 전환'},
    {keys: 'C', action: '탑뷰 / 수구 뒤 / 자유 시점'},
    {keys: 'M', action: '마세 켜기 / 끄기 (큐 각도 75°)'},
    {keys: 'X', action: '당점 초기화'},
    {keys: '?', action: '조작법 열기 / 닫기'},
  ],
  aim: [
    {keys: '← →', action: '조준 방향'},
    {keys: '↑ ↓', action: '파워'},
    {keys: 'W S A D', action: '당점 상하좌우'},
    {keys: 'Shift + 방향키 / WASD', action: '정밀 조절'},
    {keys: 'Space', action: '샷'},
  ],
  camera: [
    {keys: '← →', action: '카메라 회전'},
    {keys: '↑ ↓', action: '카메라 높이'},
    {keys: 'W S A D', action: '시점 중심 이동'},
    {keys: 'Shift + ← →', action: '정밀 회전'},
    {keys: 'Shift + ↑ ↓', action: '확대 / 축소'},
  ],
} as const;

export type ControlMode = 'aim' | 'camera';
export type StrokeMode = 'normal' | 'masse';
const directional = new Set(['arrowleft','arrowright','arrowup','arrowdown','w','a','s','d']);
const gameKeys = new Set([...directional, 'shift', ' ', 'c', 'v', 'm', 'x', 'r']);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export class GameControls {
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
    if (key.startsWith('arrow') || key === ' ') event.preventDefault();
    if (event.repeat) return null;
    if (key === 'v') { this.mode = this.mode === 'aim' ? 'camera' : 'aim'; this.held.clear(); return 'mode'; }
    if (key === 'c') { this.held.clear(); return 'cycle'; }
    if (key === 'm') { this.stroke = this.stroke === 'normal' ? 'masse' : 'normal'; return null; }
    if (key === 'x') { this.spinTop = 0; this.spinSide = 0; return null; }
    if (key === 'r') return 'restart';
    if (key === ' ' && this.mode === 'aim') return 'shoot';
    this.held.add(key);
    return null;
  }

  keyUp(event: KeyboardEvent): void { this.held.delete(event.key.toLowerCase()); }
  clear(): void { this.held.clear(); }

  tick(canAim: boolean): void {
    const fine = this.held.has('shift');
    if (canAim && this.mode === 'aim') {
      this.aimAngle += (this.held.seconds('arrowright') - this.held.seconds('arrowleft')) * (fine ? .012 : .45);
      this.power = clamp(this.power + (this.held.seconds('arrowup') - this.held.seconds('arrowdown')) * (fine ? .055 : .22), .05, 1);
      this.spinTop = clamp(this.spinTop + (this.held.seconds('w') - this.held.seconds('s')) * (fine ? .075 : .3), -1, 1);
      this.spinSide = clamp(this.spinSide + (this.held.seconds('d') - this.held.seconds('a')) * (fine ? .075 : .3), -1, 1);
    }
  }
  discard(): void { this.held.discard(); }
  shotInput() { return {angleRad:this.aimAngle, power:this.power, spinTop:this.spinTop, spinSide:this.spinSide, mode:this.stroke}; }
}
