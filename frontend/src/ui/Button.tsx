import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'tinted' | 'plain' | 'danger' | 'danger-soft';
type Size = 'sm' | 'md' | 'lg';

type Look = { variant?: Variant; size?: Size; block?: boolean; icon?: IconName; loading?: boolean };

function classes({ variant = 'secondary', size = 'md', block, iconOnly }: Look & { iconOnly?: boolean }) {
  return [
    'btn',
    variant !== 'secondary' && `btn-${variant}`,
    size !== 'md' && `btn-${size}`,
    block && 'btn-block',
    iconOnly && 'btn-icon',
  ].filter(Boolean).join(' ');
}

export function Button({ variant, size, block, icon, loading, children, className = '', type = 'button', disabled, ...rest }: Look & ComponentProps<'button'>) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      className={`${classes({ variant, size, block, iconOnly: !children })} ${className}`.trim()}
    >
      {loading && <span className="spinner" aria-hidden="true" />}
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function LinkButton({ variant, size, block, icon, children, className = '', ...rest }: Look & ComponentProps<typeof Link>) {
  return (
    <Link {...rest} className={`${classes({ variant, size, block, iconOnly: !children })} ${className}`.trim()}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}
