import type { PracticeResult } from '../game/types';

export function PracticeResultScreen({result, onAgain, onHome}: {result:PracticeResult;onAgain:()=>void;onHome:()=>void}) {
  return <div className="result-backdrop">
    <section className="result-board" role="dialog" aria-modal="true" aria-label="연습 결과">
      <div className="result-lamps"><i/><i/><i/></div>
      <div className="result-kicker">DAMAPAN · PRACTICE</div>
      <h2>연습 종료</h2>
      <p className="result-reason">마세 샷 중 천이 찢어졌습니다. 당구대가 먼저 항복했네요.</p>
      <div className="result-players">
        <div className="result-player">
          <i className={`score-ball ${result.cueBallId === 'yellow' ? 'yellow' : 'white'}`}/>
          <span>{result.name} · 마지막 수구 {result.cueBallId === 'yellow' ? '노란 공' : '흰 공'}</span>
          <strong>{result.score}</strong>
        </div>
      </div>
      <div className="result-actions">
        <button className="result-rematch" onClick={onAgain}>다시 연습하기</button>
        <button onClick={onHome}>홈으로</button>
      </div>
    </section>
  </div>;
}
