import { type KeyboardEvent, type ReactNode, useId, useRef } from 'react';

export type TabItem<T extends string> = { value: T; label: ReactNode };

export function Tabs<T extends string>({ label, items, value, onChange, children, variant = 'line', block }: {
  label: string; items: TabItem<T>[]; value: T; onChange: (value: T) => void; children?: ReactNode; variant?: 'line' | 'segmented'; block?: boolean;
}) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);

  function onKey(event: KeyboardEvent) {
    const index = items.findIndex((item) => item.value === value);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    onChange(items[next].value);
    list.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus();
  }

  return (
    <div className="stack">
      <div ref={list} role="tablist" aria-label={label} className={variant === 'segmented' ? `segmented ${block ? 'segmented-block' : ''}`.trim() : 'tabs'} onKeyDown={onKey}>
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${base}-tab-${item.value}`}
            className={variant === 'segmented' ? undefined : 'tab'}
            aria-selected={item.value === value}
            aria-controls={children ? `${base}-panel` : undefined}
            tabIndex={item.value === value ? 0 : -1}
            onClick={() => onChange(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {children && (
        <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${value}`}>
          {children}
        </div>
      )}
    </div>
  );
}
