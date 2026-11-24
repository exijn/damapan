import type { MatchResult } from '../game/types';

interface Props {
  result: MatchResult;
  me: number | null;
  rematchReady?: boolean[];
  onRematch: () => void;
  onLobby: () => void;
  canReturnLobby: boolean;
  onHome: () => void;
}

export function ResultScreen({result, me, rematchReady, onRematch, onLobby, canReturnLobby, onHome}: Props) {
  const winner = result.names[result.winnerIndex];
  const isWinner = me === result.winnerIndex;
  const phrase = result.reason === 'cloth-tear' && me !== null && result.forfeitedIndexes.includes(me)
    ? '당구대가 먼저 항복했네요.'
    : isWinner ? '오늘의 조명은 당신을 비춥니다!' : '오늘은 공이 당신 편이 아니었네요.';
  const reason = result.reason === 'target-score' ? '목표 점수 달성' : result.reason === 'cloth-tear' ? '천 파손 몰수패' : '상대 기권';
  return <div className="result-backdrop">
    <section className={`result-board ${isWinner ? 'result-win' : ''}`} role="dialog" aria-modal="true" aria-label="경기 결과">
      <div className="result-lamps"><i/><i/><i/></div>
      <div className="result-kicker">DAMAPAN · FINAL SCORE</div>
      <h2>{winner} 승리</h2>
      <p className="result-reason">{reason} · {phrase}</p>
      <div className="result-players">
        {result.names.map((name,index) => <div key={index} className={`result-player ${index === result.winnerIndex ? 'winner' : ''} ${result.forfeitedIndexes.includes(index) ? 'forfeited' : ''}`}>
          <i className={`score-ball ${index % 2 === 0 ? 'white' : 'yellow'}`}/>
          <span>{name}{index === result.winnerIndex ? ' · 승리' : result.forfeitReasons[index] === 'cloth-tear' ? ' · 천 파손 몰수패' : result.forfeitReasons[index] === 'quit' ? ' · 기권' : ''}</span>
          <strong>{result.scores[index]}</strong>
          {rematchReady && <small>{rematchReady[index] ? '재대결 준비' : '대기 중'}</small>}
        </div>)}
      </div>
      <div className="result-actions">
        <button className="result-rematch" onClick={onRematch}>{rematchReady?.[me ?? -1] ? '재대결 준비 취소' : '다시 도전하기'}</button>
        <button onClick={onLobby} disabled={!canReturnLobby}>방으로 돌아가기</button>
        <button onClick={onHome}>홈으로 이동</button>
      </div>
      {!canReturnLobby && <p className="result-footnote">방장이 대기방으로 돌아갈 수 있습니다.</p>}
    </section>
  </div>;
}
