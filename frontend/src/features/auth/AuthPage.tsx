import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { api } from '../../shared/api';
import { FieldError } from '../../shared/form';
import { ErrorMessage } from '../../shared/ui';
import { login } from './auth.api';

const email = z.email('Enter a valid email');
const schemas = {
  login: z.object({ email, password: z.string().min(1, 'Password is required') }),
  register: z.object({ email, password: z.string().min(8, 'Password must be at least 8 characters') }),
};
type Values = z.infer<typeof schemas.login>;

export function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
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
    onSuccess: () => navigate('/'),
  });

  return (
    <div className="column">
      <h1>{mode === 'login' ? 'Log in' : 'Register'}</h1>
      <form className="form" noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
        <label>Email
          <input type="email" {...form.register('email')} />
          <FieldError error={errors.email} />
        </label>
        <label>Password
          <input type="password" {...form.register('password')} />
          <FieldError error={errors.password} />
        </label>
        <button className="prominent" disabled={submit.isPending}>{mode === 'login' ? 'Log in' : 'Register'}</button>
      </form>
      <ErrorMessage error={submit.error} />
      <div>
        <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); form.clearErrors(); submit.reset(); }}>
          {mode === 'login' ? 'I need an account' : 'I already have an account'}
        </button>
      </div>
    </div>
  );
}
