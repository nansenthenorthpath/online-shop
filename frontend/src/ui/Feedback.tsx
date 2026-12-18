import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../shared/api';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const toneIcon: Record<Tone, IconName> = { info: 'info', success: 'check', warning: 'alert', danger: 'alert' };

export function Alert({ tone = 'info', title, children, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`alert ${tone === 'info' ? '' : `alert-${tone}`}`.trim()} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={toneIcon[tone]} />
      <div className="alert-body">
        {title && <span className="alert-title">{title}</span>}
        {children}
      </div>
      {action}
    </div>
  );
}

export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiError) {
    return (
      <Alert tone="danger" title={error.message || 'Something went wrong'}>
        <span className="small muted">Error {error.status} · {error.code}</span>
        {error.details !== undefined && (
          <details>
            <summary className="small">Details</summary>
            <pre>{JSON.stringify(error.details, null, 2)}</pre>
          </details>
        )}
      </Alert>
    );
  }
  return <Alert tone="danger" title="Something went wrong">{error instanceof Error ? error.message : String(error)}</Alert>;
}

export function EmptyState({ icon = 'package', title, children, actions }: { icon?: IconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} /></div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'We could not load this' }: { error: unknown; onRetry?: () => void; title?: string }) {
  const detail = error instanceof ApiError ? error.message : error instanceof Error ? error.message : undefined;
  return (
    <div className="empty" role="alert">
      <div className="empty-icon"><Icon name="alert" /></div>
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      <div className="empty-actions">
        {onRetry && !(error instanceof ApiError && error.status >= 400 && error.status < 500) && <Button icon="refresh" onClick={onRetry}>Try again</Button>}
        <Link className="btn btn-tinted" to="/">Back to the shop</Link>
      </div>
    </div>
  );
}

export function Skeleton({ width, height, style, className = '' }: { width?: string | number; height?: string | number; style?: CSSProperties; className?: string }) {
  return <span className={`skeleton ${className}`.trim()} style={{ width, height, ...style }} aria-hidden="true" />;
}

export function LoadingBlock({ label = 'Loading', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="stack" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">{label}…</span>
      <Skeleton height="2rem" width="40%" />
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height="3.5rem" />)}
    </div>
  );
}

export function Progress({ value, max = 100, tone, label, indeterminate }: { value?: number; max?: number; tone?: 'success' | 'warning' | 'danger'; label: string; indeterminate?: boolean }) {
  const percent = indeterminate || value === undefined ? undefined : Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      className={`progress ${tone ? `progress-${tone}` : ''} ${indeterminate ? 'progress-indeterminate' : ''}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={indeterminate ? undefined : value}
    >
      <span style={percent === undefined ? undefined : ({ '--value': `${percent}%` } as CSSProperties)} />
    </div>
  );
}

export function Badge({ tone, children, plain }: { tone?: Tone | 'neutral'; children: ReactNode; plain?: boolean }) {
  const cls = ['badge', tone && tone !== 'neutral' && `badge-${tone}`, plain && 'badge-plain'].filter(Boolean).join(' ');
  return <span className={cls}>{children}</span>;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" className="cluster"><span className="spinner" aria-hidden="true" /><span className="visually-hidden">{label}</span></span>;
}

export type Step = { label: string; state: 'done' | 'current' | 'upcoming' | 'error' };

export function Stepper({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <ol className="stepper" aria-label={label}>
      {steps.map((step) => (
        <li key={step.label} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}
