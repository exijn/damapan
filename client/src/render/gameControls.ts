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

export class GameControls {
  private allowRestart: boolean;
  constructor(allowRestart = false) { this.allowRestart = allowRestart; }
  readonly held = new HeldKeys();
  stroke: StrokeMode = 'normal';
  aimAngle = -Math.PI / 2;
  power = .55;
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

  keyDown(event: KeyboardEvent, helpOpen: boolean): 'shoot' | 'cycle' | 'restart' | null {
    if (!GameControls.ownsFocus(helpOpen) || event.ctrlKey || event.metaKey || event.altKey) return null;
    const key = event.key.toLowerCase();
    if (!gameKeys.has(key)) return null;
    if (key.startsWith('arrow') || key === CONTROL_KEYS.shoot) event.preventDefault();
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
    if (key === CONTROL_KEYS.shoot) return 'shoot';
    this.held.add(key);
    return null;
  }

  keyUp(event: KeyboardEvent): void { this.held.delete(event.key.toLowerCase()); }
  clear(): void { this.held.clear(); }

  tick(canAim: boolean): void {
    const fine = this.held.has(CONTROL_KEYS.fine);
    if (canAim) {
      this.aimAngle += (this.held.seconds(CONTROL_KEYS.aimRight) - this.held.seconds(CONTROL_KEYS.aimLeft)) * (fine ? .012 : .45);
      this.power = clamp(this.power + (this.held.seconds(CONTROL_KEYS.powerUp) - this.held.seconds(CONTROL_KEYS.powerDown)) * (fine ? .055 : .22), .05, 1);
      this.spinTop = clamp(this.spinTop + (this.held.seconds(CONTROL_KEYS.tipUp) - this.held.seconds(CONTROL_KEYS.tipDown)) * (fine ? .075 : .3), -1, 1);
      this.spinSide = clamp(this.spinSide + (this.held.seconds(CONTROL_KEYS.tipRight) - this.held.seconds(CONTROL_KEYS.tipLeft)) * (fine ? .075 : .3), -1, 1);
    }
  }
  discard(): void { this.held.discard(); }
  shotInput() { return {angleRad:this.aimAngle, power:this.power, spinTop:this.spinTop, spinSide:this.spinSide, mode:this.stroke}; }
}
