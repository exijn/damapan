import { useState } from 'react';
import { Avatar } from '../avatars/Avatar';
import { Brand } from '../Brand';
import type { SignUpRequest } from './types';

interface Props {
  onSubmit: (req: SignUpRequest) => Promise<void>;
  onSwitchToLogin: () => void;
  onBack: () => void;
  pending?: boolean;
  error?: string | null;
}

export function SignUpScreen({ onSubmit, onSwitchToLogin, onBack, pending, error }: Props) {
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');

  const canSubmit = nickname.trim().length >= 2 && password.length >= 4 && !pending;

  return (
    <div className="screen-center">
      <div className="panel">
        <Brand />
        <div className="panel-kicker">회원가입</div>
        <h1>닉네임 만들기</h1>
        <div className="panel-rule" />

        <div className="identity-avatar-preview">
          <Avatar seed={nickname || 'preview'} size={56} />
          <span>닉네임을 입력하면 아바타가 바로 정해져요</span>
        </div>

        <div className="setup-section">
          <div className="setup-label">닉네임</div>
          <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={16} placeholder="2~16자" />
        </div>
        <div className="setup-section">
          <div className="setup-label">비밀번호</div>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={64} placeholder="4자 이상" />
        </div>

        {error && (
          <p className="setup-note" style={{ color: 'var(--danger)', borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
            {error}
          </p>
        )}

        <div className="setup-section">
          <button
            className="start-btn"
            disabled={!canSubmit}
            onClick={() => void onSubmit({ nickname: nickname.trim(), password })}
          >
            {pending ? '만드는 중...' : '가입하기'}
          </button>
        </div>

        <button className="back-btn-inline" onClick={onSwitchToLogin}>
          이미 계정이 있어요
        </button>
        <button className="back-btn-inline" onClick={onBack}>
          뒤로
        </button>
      </div>
    </div>
  );
}
