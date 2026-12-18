import { type ComponentProps, type ReactNode, useId } from 'react';
import type { FieldError } from 'react-hook-form';
import { Icon, type IconName } from './Icon';

type Shared = { label: ReactNode; hint?: ReactNode; error?: FieldError | string; optional?: boolean };

function message(error: Shared['error']) {
  return typeof error === 'string' ? error : error?.message;
}

function Frame({ label, hint, error, optional, id, children }: Shared & { id: string; children: ReactNode }) {
  const text = message(error);
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {optional && <span className="optional"> (optional)</span>}
      </label>
      {children}
      {hint && !text && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}
      {text && <span className="field-error" id={`${id}-error`} role="alert">{text}</span>}
    </div>
  );
}

function describe(id: string, props: Shared) {
  const text = message(props.error);
  return {
    id,
    'aria-invalid': text ? true : undefined,
    'aria-describedby': text ? `${id}-error` : props.hint ? `${id}-hint` : undefined,
  } as const;
}

type InputProps = Shared & Omit<ComponentProps<'input'>, 'id'> & { icon?: IconName; small?: boolean };

export function TextField({ label, hint, error, optional, icon, small, className = '', ...rest }: InputProps) {
  const id = useId();
  const input = <input {...rest} {...describe(id, { label, hint, error })} className={`input ${small ? 'input-sm' : ''} ${className}`.trim()} />;
  return (
    <Frame {...{ label, hint, error, optional, id }}>
      {icon ? <div className="input-wrap"><Icon name={icon} />{input}</div> : input}
    </Frame>
  );
}

export function SelectField({ label, hint, error, optional, children, className = '', ...rest }: Shared & Omit<ComponentProps<'select'>, 'id'>) {
  const id = useId();
  return (
    <Frame {...{ label, hint, error, optional, id }}>
      <select {...rest} {...describe(id, { label, hint, error })} className={`select ${className}`.trim()}>{children}</select>
    </Frame>
  );
}

export function TextareaField({ label, hint, error, optional, className = '', ...rest }: Shared & Omit<ComponentProps<'textarea'>, 'id'>) {
  const id = useId();
  return (
    <Frame {...{ label, hint, error, optional, id }}>
      <textarea {...rest} {...describe(id, { label, hint, error })} className={`textarea ${className}`.trim()} />
    </Frame>
  );
}

export function Checkbox({ label, hint, className = '', ...rest }: { label: ReactNode; hint?: ReactNode } & Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className={`check ${className}`.trim()}>
      <input type="checkbox" {...rest} />
      <span>{label}{hint && <small className="muted" style={{ display: 'block' }}>{hint}</small>}</span>
    </label>
  );
}

export function Switch({ label, hint, ...rest }: { label: ReactNode; hint?: ReactNode } & Omit<ComponentProps<'input'>, 'type' | 'role'>) {
  return (
    <label className="switch">
      <span>{label}{hint && <small className="muted" style={{ display: 'block' }}>{hint}</small>}</span>
      <input type="checkbox" role="switch" {...rest} />
    </label>
  );
}

export function OptionCard({ title, description, trailing, ...rest }: { title: ReactNode; description?: ReactNode; trailing?: ReactNode } & Omit<ComponentProps<'input'>, 'type' | 'title'> & { type?: 'radio' | 'checkbox' }) {
  const { type = 'radio', ...input } = rest;
  return (
    <label className="option-card">
      <input type={type} {...input} />
      <span className="option-body">
        <span className="option-title">{title}</span>
        {description && <small className="muted" style={{ display: 'block' }}>{description}</small>}
      </span>
      {trailing && <span className="option-trail">{trailing}</span>}
    </label>
  );
}

export function Quantity({ value, min = 1, max, onChange, disabled, label }: { value: number; min?: number; max?: number; onChange: (value: number) => void; disabled?: boolean; label: string }) {
  return (
    <div className="qty" role="group" aria-label={label}>
      <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" /></button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="Increase quantity" disabled={disabled || (max !== undefined && value >= max)} onClick={() => onChange(value + 1)}><Icon name="plus" /></button>
    </div>
  );
}
