import './cloth-tear-cutscene.css';

export const CLOTH_TEAR_DURATION_MS = 9000;
export const CLOTH_TEAR_SKIP_MS = 3200;

export function ClothTearCutscene({elapsed, onSkip}: {elapsed:number; onSkip:()=>void}) {
  return <div className={`cloth-cutscene${elapsed >= 8000 ? ' cloth-cutscene-ending' : ''}`} role="dialog" aria-modal="true" aria-label="천 파손">
    {elapsed < 1300 && <div className="cloth-cutscene-heading">앗, 잠깐만요!</div>}
    {elapsed >= 1100 && elapsed < 3300 && <div className="cloth-cutscene-detail">천에 작은 흠집이 났네요…</div>}
    {elapsed >= 2400 && <div className="cloth-owner" aria-hidden="true">
      <div className="cloth-owner-head"><span className="cloth-owner-eye" /><span className="cloth-owner-smile" /></div>
      <div className="cloth-owner-body"><span className="cloth-owner-arm" /></div>
    </div>}
    {elapsed >= 4400 && <div className="cloth-owner-speech">손님, 공만 치셔야죠.<br />천까지 치시면 어떡해요!</div>}
    {elapsed >= CLOTH_TEAR_SKIP_MS && <button className="cloth-cutscene-skip" onClick={onSkip}>건너뛰기 <kbd>Space</kbd></button>}
  </div>;
}
