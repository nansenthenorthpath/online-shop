import { useSyncExternalStore } from 'react';

type Key = 'token' | 'cartId';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export const session = {
  get: (key: Key) => localStorage.getItem(key),
  set(key: Key, value: string | null) {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    emit();
  },
};

export function useSession(key: Key) {
  return useSyncExternalStore(subscribe, () => session.get(key));
}
