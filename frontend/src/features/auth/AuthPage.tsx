import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../shared/api';
import { ErrorMessage } from '../../shared/ui';
import { login } from './auth.api';

export function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = useMutation({
    mutationFn: async () => {
      if (mode === 'register') {
        await api('/auth/register', { method: 'POST', body: { email, password } });
      }
      await login(email, password);
    },
    onSuccess: () => navigate('/'),
  });

  return (
    <div className="column">
      <h1>{mode === 'login' ? 'Log in' : 'Register'}</h1>
      <form className="form" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <label>Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>Password
          <input type="password" required minLength={mode === 'register' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="prominent" disabled={submit.isPending}>{mode === 'login' ? 'Log in' : 'Register'}</button>
      </form>
      <ErrorMessage error={submit.error} />
      <div>
        <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); submit.reset(); }}>
          {mode === 'login' ? 'I need an account' : 'I already have an account'}
        </button>
      </div>
    </div>
  );
}
