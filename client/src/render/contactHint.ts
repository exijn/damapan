import type { Mesh } from '@babylonjs/core';
import { BALL_RADIUS } from '../game/constants';
import { firstContact, type AimBall } from '../game/firstContact';
export function contactHint(marker: Mesh, cue: AimBall | undefined, balls: AimBall[], angle: number, sideSpin: number, enabled: boolean) {
  marker.setEnabled(false);
  if (!enabled || !cue) return '';
  if (Math.abs(sideSpin) > 0.01) return '횡회전: 곡선 진로로 두께 보조 숨김';
  const hit = firstContact(cue, balls, angle);
  if (!hit) return '접촉 없음 · 첫 쿠션 전 직선 기준';
  marker.setEnabled(true);
  marker.position.set(hit.x, BALL_RADIUS * 1.5, hit.y);
  const name = hit.id === 'white' ? '흰 공' : hit.id === 'yellow' ? '노란 공' : '빨간 공';
  // Left/right is relative to the shooter looking down the aim direction.
  return `${name} · 두께 ${hit.thickness === 100 ? '정면' : `${hit.side > 0 ? '오른쪽' : '왼쪽'} ${hit.thickness}%`} · 직선 기준/파워 미반영`;
}
