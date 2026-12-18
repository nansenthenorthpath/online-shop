import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { api } from '../../shared/api';
import { Button, ErrorMessage, Tabs, TextField, usePageTitle } from '../../ui';
import { login } from './auth.api';

const email = z.email('Enter a valid email');
const schemas = {
  login: z.object({ email, password: z.string().min(1, 'Password is required') }),
  register: z.object({ email, password: z.string().min(8, 'Password must be at least 8 characters') }),
};
type Values = z.infer<typeof schemas.login>;
type Mode = keyof typeof schemas;

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [mode, setMode] = useState<Mode>('login');
  usePageTitle(mode === 'login' ? 'Log in' : 'Create account');
  const form = useForm<Values>({
    resolver: zodResolver(schemas[mode]),
    defaultValues: { email: '', password: '' },
  });
  const { errors } = form.formState;
  const submit = useMutation({
    mutationFn: async (values: Values) => {
      if (mode === 'register') {
        await api('/auth/register', { method: 'POST', body: values });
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
          label="Account"
          value={mode}
          items={[{ value: 'login', label: 'Log in' }, { value: 'register', label: 'Register' }]}
          onChange={(next) => { setMode(next); form.clearErrors(); submit.reset(); }}
        />
        <form className="stack" noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
          <TextField label="Email" type="email" autoComplete="email" error={errors.email} {...form.register('email')} />
          <TextField
            label="Password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            hint={mode === 'register' ? 'At least 8 characters.' : undefined}
            error={errors.password}
            {...form.register('password')}
          />
          <Button type="submit" variant="primary" size="lg" block loading={submit.isPending}>{mode === 'login' ? 'Log in' : 'Register'}</Button>
        </form>
        <ErrorMessage error={submit.error} />
      </div>
    </div>
  );
}
