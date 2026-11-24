import { useState } from 'react';
import { Brand } from '../Brand';
import type { LoginRequest } from './types';

interface Props {
  onSubmit: (req: LoginRequest) => Promise<void>;
  onSwitchToSignUp: () => void;
  onBack: () => void;
  pending?: boolean;
  error?: string | null;
}

export function LoginScreen({ onSubmit, onSwitchToSignUp, onBack, pending, error }: Props) {
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');

  const canSubmit = nickname.trim().length > 0 && password.length > 0 && !pending;

  return (
    <div className="screen-center">
      <div className="panel">
        <Brand />
        <div className="panel-kicker">로그인</div>
        <h1>다시 만나서 반가워요</h1>
        <div className="panel-rule" />

        <div className="setup-section">
          <div className="setup-label">닉네임</div>
          <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={16} />
        </div>
        <div className="setup-section">
          <div className="setup-label">비밀번호</div>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
        </div>

        {error && (
          <p className="setup-note" style={{ color: 'var(--danger)', borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
            {error}
          </p>
        )}

        <div className="setup-section">
          <button className="start-btn" disabled={!canSubmit} onClick={() => void onSubmit({ nickname: nickname.trim(), password })}>
            {pending ? '확인 중...' : '로그인'}
          </button>
        </div>

        <button className="back-btn-inline" onClick={onSwitchToSignUp}>
          계정이 없어요, 만들기
        </button>
        <button className="back-btn-inline" onClick={onBack}>
          뒤로
        </button>
      </div>
    </div>
  );
}
