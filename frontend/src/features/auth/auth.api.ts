import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api';
import { session, useSession } from '../../shared/session';
import type { User } from '../../shared/types';

export function useUser() {
  const token = useSession('token');
  const me = useQuery({
    queryKey: ['me', token],
    queryFn: () => api<User>('/auth/me'),
    enabled: !!token,
  });
  return { user: token ? me.data : undefined, isLoading: !!token && me.isLoading };
}

export function useLogout() {
  const client = useQueryClient();
  return () => {
    session.set('token', null);
    session.set('cartId', null);
    client.clear();
  };
}

export async function login(email: string, password: string) {
  const cartId = session.get('token') ? null : session.get('cartId');
  const { accessToken } = await api<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: { email, password, ...(cartId && { cartId }) },
  });
  session.set('token', accessToken);
  const cart = await api<{ id: string }>('/carts', { method: 'POST', body: {} });
  session.set('cartId', cart.id);
}
