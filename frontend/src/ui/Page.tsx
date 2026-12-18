import { type ReactNode, useEffect } from 'react';

export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = title === 'Shop' ? 'Shop' : `${title} · Shop`;
  }, [title]);
}

export function PageHeader({ title, subtitle, actions, visible }: { title: string; subtitle?: ReactNode; actions?: ReactNode; visible?: boolean }) {
  usePageTitle(title);
  if (!visible && !subtitle && !actions) return <h1 className="visually-hidden">{title}</h1>;
  return (
    <header className="page-header">
      {visible ? (
        <div className="stack-sm">
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
      ) : (
        <div>
          <h1 className="visually-hidden">{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
      )}
      {actions && <div className="cluster">{actions}</div>}
    </header>
  );
}
