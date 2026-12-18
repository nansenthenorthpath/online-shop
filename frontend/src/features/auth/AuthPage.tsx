import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';
import { api } from '../../shared/api';
import { Button, Checkbox, ErrorMessage, Icon, Tabs, TextField, usePageTitle } from '../../ui';
import { type AuthValues, loginSchema, passwordRules, passwordScore, registerSchema } from './auth.schema';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, isDemo } from '../../demo';
import { login } from './auth.api';

const schemas = { login: loginSchema, register: registerSchema };
type Values = AuthValues;
type Mode = keyof typeof schemas;

function Strength({ password }: { password: string }) {
  const { score, label } = passwordScore(password);
  return (
    <div className="stack-sm" aria-live="polite">
      <div className="meter" role="progressbar" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={password ? score : 0} data-level={password ? (score >= 3 ? 'good' : score >= 2 ? 'fair' : 'weak') : 'none'}>
        {[1, 2, 3, 4].map((n) => <span key={n} data-on={password && score >= n ? 'true' : undefined} />)}
      </div>
      <div className="cluster-between small">
        <span className="meter-label" data-level={password ? (score >= 3 ? 'good' : score >= 2 ? 'fair' : 'weak') : 'none'}>{password ? label : 'Choose a strong password'}</span>
      </div>
      <ul className="rules">
        {passwordRules.map((rule) => (
          <li key={rule.id} data-ok={rule.test(password) || undefined}><Icon name={rule.test(password) ? 'check' : 'minus'} />{rule.label}</li>
        ))}
      </ul>
    </div>
  );
}

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [mode, setMode] = useState<Mode>('login');
  usePageTitle(mode === 'login' ? 'Log in' : 'Create account');
  const [reveal, setReveal] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schemas[mode]) as Resolver<Values>,
    mode: 'onTouched',
    defaultValues: { email: '', password: '', confirmPassword: '' },
  });
  const password = form.watch('password');
  const { errors } = form.formState;
  const submit = useMutation({
    mutationFn: async (values: Values) => {
      if (mode === 'register') {
        await api('/auth/register', { method: 'POST', body: { email: values.email, password: values.password } });
      }
      await login(values.email, values.password);
    },
    onSuccess: () => navigate(from, { replace: true }),
  });

  return (
    <div className="auth">
      <div className="card auth-card">
        <h1 className="visually-hidden">{mode === 'login' ? 'Log in' : 'Create account'}</h1>
        <Tabs
          variant="segmented"
          block
          label="Account"
          value={mode}
          items={[{ value: 'login', label: 'Log in' }, { value: 'register', label: 'Register' }]}
          onChange={(next) => { setMode(next); form.clearErrors(); form.setValue('confirmPassword', ''); submit.reset(); }}
        />
        <form className="stack" noValidate onSubmit={form.handleSubmit((values) => submit.mutate({ ...values }))}>
          <TextField label="Email" type="email" autoComplete="email" error={errors.email} {...form.register('email')} />
          <TextField
            label="Password"
            type={reveal ? 'text' : 'password'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            error={errors.password}
            {...form.register('password', { deps: mode === 'register' ? ['confirmPassword'] : [] })}
          />
          {mode === 'register' && (
            <>
              <Strength password={password} />
              <TextField label="Repeat password" type={reveal ? 'text' : 'password'} autoComplete="new-password" error={errors.confirmPassword} {...form.register('confirmPassword')} />
            </>
          )}
          <Checkbox label="Show password" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
          <Button type="submit" variant="primary" size="lg" block loading={submit.isPending}>{mode === 'login' ? 'Log in' : 'Create account'}</Button>
        </form>
        <ErrorMessage error={submit.error} />
        {isDemo && mode === 'login' && (
          <div className="demo-accounts stack-sm" role="group" aria-label="Demo accounts">
            <span className="small muted">Try a demo account</span>
            <div className="chip-row wrap">
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.email} type="button" className="chip" onClick={() => { form.setValue('email', a.email, { shouldValidate: true }); form.setValue('password', DEMO_PASSWORD, { shouldValidate: true }); }}>
                  {a.role}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="auth-switch muted">
          {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
          <button type="button" className="link-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); form.clearErrors(); form.setValue('confirmPassword', ''); submit.reset(); }}>
            {mode === 'login' ? 'Create an account' : 'Log in'}
          </button>
        </p>
      </div>
    </div>
  );
}
