import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../shared/api';
import { session, useSession } from '../../shared/session';
import type { Cart } from '../../shared/types';
import { useToast } from '../../ui';

export function useCart() {
  const id = useSession('cartId');
  return useQuery({
    queryKey: ['cart', id],
    queryFn: async () => {
      try {
        return await api<Cart>(`/carts/${id}`);
      } catch (error) {
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          session.set('cartId', null);
          return null;
        }
        throw error;
      }
    },
    enabled: !!id,
  });
}

let creating: Promise<string> | null = null;

async function ensureCart() {
  const existing = session.get('cartId');
  if (existing) return existing;
  creating ??= api<Cart>('/carts', { method: 'POST', body: {} })
    .then((cart) => {
      session.set('cartId', cart.id);
      return cart.id;
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

export async function addToCart(variantId: string, quantity: number) {
  const add = async () =>
    api<Cart>(`/carts/${await ensureCart()}/items`, { method: 'POST', body: { variantId, quantity } });
  try {
    return await add();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.message === 'Cart not found') {
      session.set('cartId', null);
      return add();
    }
    throw error;
  }
}

export function useAddToCart() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) => addToCart(variantId, quantity),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['cart'] });
      toast({ title: 'Added to cart', tone: 'success', link: { to: '/cart', label: 'View cart' } });
    },
    onError: (error) => toast({ title: 'Could not add to cart', description: error.message, tone: 'danger' }),
  });
}
