import './cloth-tear-cutscene.css';

export function ClothTearCutscene({elapsed, onSkip}: {elapsed:number; onSkip:()=>void}) {
  return <div className="cloth-cutscene" role="dialog" aria-modal="true" aria-label="천 파손">
    <div className="cloth-cutscene-heading">잠깐만요!</div>
    <div className="cloth-owner" aria-hidden="true">
      <div className="cloth-owner-head"><span className="cloth-owner-eye" /><span className="cloth-owner-smile" /></div>
      <div className="cloth-owner-body"><span className="cloth-owner-arm" /></div>
    </div>
    <div className="cloth-owner-speech">손님, 공만 치셔야죠.<br />천까지 치시면 어떡해요!</div>
    {elapsed >= 2000 && <button className="cloth-cutscene-skip" onClick={onSkip}>건너뛰기 <kbd>Space</kbd></button>}
  </div>;
}
