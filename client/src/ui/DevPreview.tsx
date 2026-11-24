import { useState } from 'react';
import { Avatar } from './avatars/Avatar';
import { SignUpScreen } from './identity/SignUpScreen';
import { LoginScreen } from './identity/LoginScreen';
import { ProfileScreen } from './identity/ProfileScreen';
import { EmotePicker } from './social/EmotePicker';
import { EmoteBubble } from './social/EmoteBubble';
import { emoteLabel } from './social/emotes';
import { ResultScreen } from './ResultScreen';
import type { MatchResult } from '../game/types';
import type { AuthUser, HeadToHeadRecord, MatchHistoryEntry } from './identity/types';

const WIN_RESULT: MatchResult = {
  reason: 'target-score',
  winnerIndex: 0,
  forfeitedIndexes: [],
  forfeitReasons: [null, null],
  scores: [15, 11],
  names: ['나', '상대'],
};
const TEAR_RESULT: MatchResult = {
  reason: 'cloth-tear',
  winnerIndex: 1,
  forfeitedIndexes: [0],
  forfeitReasons: ['cloth-tear', null, null],
  scores: [6, 9, 4],
  names: ['나', '상대A', '상대B'],
};

const SAMPLE_USER: AuthUser = { id: 'preview', nickname: '다마왕', avatarSeed: 'preview-user', createdAt: '2026-10-01T00:00:00Z' };
const SAMPLE_RECENT: MatchHistoryEntry[] = [
  { id: '1', mode: 'fourball', opponentNicknames: ['상대A'], result: 'win', score: 15, opponentScore: 11, endReason: 'target-score', playedAt: '2026-11-20T00:00:00Z' },
  { id: '2', mode: 'threecushion', opponentNicknames: ['상대B'], result: 'loss', score: 7, opponentScore: 10, endReason: 'target-score', playedAt: '2026-11-18T00:00:00Z' },
];
const SAMPLE_H2H: HeadToHeadRecord[] = [
  { opponentNickname: '상대A', wins: 4, losses: 2 },
  { opponentNickname: '상대B', wins: 1, losses: 3 },
];

/** UI_PREVIEW_ONLY: visual QA harness for not-yet-connected screens. Not reachable from the real menu. */
export function DevPreview() {
  const [muted, setMuted] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);

  return (
    <div className="ui-preview-gallery">
      <p style={{ fontSize: 12, color: '#a33227' }}>
        UI 미리보기 전용 화면입니다 (?preview=identity). 실제 메뉴에서는 연결되지 않습니다 — 핸드오프 문서 참고.
      </p>

      <section>
        <h2>Avatar variants (deterministic by seed)</h2>
        <div style={{ display: 'flex', gap: 12 }}>
          {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => (
            <Avatar key={s} seed={s} size={40} />
          ))}
        </div>
      </section>

      <section>
        <h2>SignUpScreen</h2>
        <div className="ui-preview-block">
          <SignUpScreen onSubmit={async () => {}} onSwitchToLogin={() => {}} onBack={() => {}} />
        </div>
      </section>

      <section>
        <h2>LoginScreen</h2>
        <div className="ui-preview-block">
          <LoginScreen onSubmit={async () => {}} onSwitchToSignUp={() => {}} onBack={() => {}} />
        </div>
      </section>

      <section>
        <h2>ProfileScreen — disconnected (honest empty state)</h2>
        <div className="ui-preview-block">
          <ProfileScreen user={SAMPLE_USER} connected={false} recent={[]} headToHead={[]} onLogout={() => {}} onBack={() => {}} />
        </div>
      </section>

      <section>
        <h2>ProfileScreen — sample data (preview only, not real)</h2>
        <div className="ui-preview-block">
          <ProfileScreen user={SAMPLE_USER} connected recent={SAMPLE_RECENT} headToHead={SAMPLE_H2H} onLogout={() => {}} onBack={() => {}} />
        </div>
      </section>

      <section>
        <h2>ResultScreen — real component, target-score win (sample result)</h2>
        <div className="ui-preview-block">
          <ResultScreen result={WIN_RESULT} me={0} onRematch={() => {}} onLobby={() => {}} canReturnLobby onHome={() => {}} />
        </div>
      </section>

      <section>
        <h2>ResultScreen — real component, 3-player cloth-tear forfeit (sample result)</h2>
        <div className="ui-preview-block">
          <ResultScreen
            result={TEAR_RESULT}
            me={0}
            rematchReady={[false, true, false]}
            onRematch={() => {}}
            onLobby={() => {}}
            canReturnLobby={false}
            onHome={() => {}}
          />
        </div>
      </section>

      <section>
        <h2>EmotePicker + bubble (local-only; no server message yet)</h2>
        <div style={{ position: 'relative', display: 'inline-block', padding: 40 }}>
          {bubble && <EmoteBubble text={bubble} onDone={() => setBubble(null)} />}
          <EmotePicker onSend={(id) => setBubble(emoteLabel(id))} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
        </div>
      </section>
    </div>
  );
}
