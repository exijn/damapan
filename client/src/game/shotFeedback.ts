import type { PhysicsEvent } from './physics';
import type { GameMode, ShotOutcome } from './types';

export interface ShotVisual {
  x: number;
  y: number;
  label: string;
  kind: 'impact' | 'candidate' | 'score' | 'foul';
  serial: number;
}

/** Contact messages are provisional. The engine's settled outcome is final. */
export class ShotFeedbackTracker {
  private contacts = new Set<string>();
  private cushions = 0;
  private foul = false;
  private serial = 0;
  private candidate = false;
  private lastContact: {x:number; y:number} | null = null;
  previewPoint = 0;

  reset(): void {
    this.contacts.clear(); this.cushions = 0; this.foul = false;
    this.candidate = false; this.lastContact = null; this.previewPoint = 0;
  }

  contact(events: PhysicsEvent[], mode: GameMode, cueId: string, backPenalty: boolean, everScored: boolean): ShotVisual | null {
    let visual: ShotVisual | null = null;
    for (const event of events) {
      visual = {x:event.x, y:event.y, kind:'impact', label:'', serial:++this.serial};
      if (event.type === 'cushion') {
        if (event.ball === cueId) this.cushions++;
        continue;
      }
      const other = event.a === cueId ? event.b : event.b === cueId ? event.a : null;
      if (!other) continue;
      this.lastContact = {x:event.x, y:event.y};
      if (mode === 'fourball' && (other === 'white' || other === 'yellow')) {
        this.foul = true; this.previewPoint = 0;
        visual = {...visual, kind:'foul', label:backPenalty && !everScored ? '-1' : '파울'};
      } else if (mode === 'fourball' && other.startsWith('red')) {
        this.contacts.add(other);
        if (this.contacts.size === 2 && !this.foul && !this.candidate) {
          this.candidate = true;
          visual = {...visual, kind:'candidate', label:'득점 후보'};
        }
      } else if (mode === 'threecushion' && !this.contacts.has(other)) {
        this.contacts.add(other);
        if (this.contacts.size === 2 && this.cushions >= 3) {
          this.previewPoint = 1;
          visual = {...visual, kind:'score', label:'+1'};
        }
      }
    }
    return visual;
  }

  final(outcome: ShotOutcome | null, cue: {x:number; y:number}): ShotVisual | null {
    this.previewPoint = 0;
    if (!outcome || !['foul','score','finish-win'].includes(outcome.kind)) return null;
    const position = this.contacts.size === 0 && outcome.kind === 'foul' ? cue : this.lastContact ?? cue;
    const kind = outcome.kind === 'foul' ? 'foul' : 'score';
    const label = kind === 'score' ? '+1' : outcome.kind === 'foul' && outcome.scoreDelta === -1 ? '-1' : '파울';
    // A final result replaces the provisional label, including late foul precedence.
    return {...position, kind, label, serial:++this.serial};
  }
}
