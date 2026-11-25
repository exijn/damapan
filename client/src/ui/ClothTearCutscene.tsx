import './cloth-tear-cutscene.css';

export const CLOTH_TEAR_DURATION_MS = 12000;
export const CLOTH_TEAR_SKIP_MS = 3200;

export function ClothTearCutscene({elapsed, onSkip}: {elapsed:number; onSkip:()=>void}) {
  return <div className={`cloth-cutscene${elapsed >= CLOTH_TEAR_DURATION_MS - 1000 ? ' cloth-cutscene-ending' : ''}`} role="dialog" aria-modal="true" aria-label="천 파손">
    {elapsed < 1500 && <div className="cloth-cutscene-heading">앗, 잠깐만요!</div>}
    {elapsed >= 1200 && <div className="cloth-tear-graphic" aria-hidden="true">
      <svg viewBox="0 0 220 140" width="220" height="140">
        <rect x="4" y="4" width="212" height="132" rx="6" className="cloth-tear-felt" />
        <path d="M60 20 L58 120" className="cloth-tear-felt-seam" />
        <path d="M160 20 L162 120" className="cloth-tear-felt-seam" />
        <path d="M70 58 L92 66 L84 50 L108 72 L96 44 L128 82 L112 48 L150 90" className="cloth-tear-rip" />
        <path d="M70 58 L92 66 L84 50 L108 72 L96 44 L128 82 L112 48 L150 90" className="cloth-tear-rip-glow" />
        <ellipse cx="92" cy="66" rx="7" ry="4" className="cloth-tear-hole" />
        <ellipse cx="120" cy="76" rx="9" ry="5" className="cloth-tear-hole" />
      </svg>
      <div className="cloth-tear-graphic-caption">천이 찢어졌습니다!</div>
    </div>}
    {elapsed >= 1800 && elapsed < 4600 && <div className="cloth-cutscene-detail">천에 흠집이 크게 났네요…</div>}
    {elapsed >= 3400 && <div className="cloth-owner" aria-hidden="true">
      <div className="cloth-owner-head"><span className="cloth-owner-eye" /><span className="cloth-owner-smile" /></div>
      <div className="cloth-owner-body"><span className="cloth-owner-arm" /></div>
    </div>}
    {elapsed >= 5600 && <div className="cloth-owner-speech">손님, 공만 치셔야죠.<br />천까지 치시면 어떡해요!</div>}
    {elapsed >= CLOTH_TEAR_SKIP_MS && <button className="cloth-cutscene-skip" onClick={onSkip}>건너뛰기 <kbd>Space</kbd></button>}
  </div>;
}
