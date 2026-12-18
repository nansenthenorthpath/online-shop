import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from './Button';
import { Icon } from './Icon';

type Tone = 'info' | 'success' | 'danger';
type ToastInput = { title: string; description?: string; tone?: Tone; link?: { to: string; label: string } };
type Item = ToastInput & { id: number; leaving?: boolean };

const Context = createContext<(toast: ToastInput) => void>(() => undefined);

export function useToast() {
  return useContext(Context);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(0);
  const region = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    setTimeout(() => setItems((list) => list.filter((item) => item.id !== id)), 200);
  }, []);

  const push = useCallback((toast: ToastInput) => {
    const id = next.current++;
    setItems((list) => [...list.slice(-2), { ...toast, id }]);
    setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);

  useEffect(() => {
    const element = region.current;
    if (!element || typeof element.showPopover !== 'function') return;
    if (items.length > 0) {
      if (!element.matches(':popover-open')) element.showPopover();
    } else if (element.matches(':popover-open')) {
      element.hidePopover();
    }
  }, [items.length]);

  const value = useMemo(() => push, [push]);

  return (
    <Context.Provider value={value}>
      {children}
      <div className="toast-region" popover="manual" ref={region} aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div key={item.id} className="toast" data-tone={item.tone ?? 'info'} data-leaving={item.leaving || undefined} role="status">
            <Icon name={item.tone === 'danger' ? 'alert' : 'check'} />
            <div className="toast-text">
              <div className="toast-title">{item.title}</div>
              {item.description && <div className="toast-desc">{item.description}</div>}
            </div>
            {item.link && <Link className="btn btn-tinted btn-sm" to={item.link.to}>{item.link.label}</Link>}
            <Button variant="plain" size="sm" icon="x" aria-label="Dismiss" onClick={() => dismiss(item.id)} />
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}
