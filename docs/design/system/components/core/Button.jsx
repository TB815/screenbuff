import React from 'react';
import { Icon } from './Icon.jsx';

const SIZES = { sm: { h: 36, px: 14, fs: 13 }, md: { h: 44, px: 18, fs: 15 }, lg: { h: 52, px: 22, fs: 16 } };
const VARIANTS = {
  primary: { background: 'var(--accent)', color: 'var(--on-accent)' },
  secondary: { background: 'var(--surface-3)', color: 'var(--text)' },
  ghost: { background: 'transparent', color: 'var(--accent)' },
  danger: { background: 'var(--danger)', color: 'var(--on-danger)' },
};

export function Button({ variant = 'primary', size = 'md', icon, full, disabled, children, onClick, style, ...rest }) {
  const s = SIZES[size] || SIZES.md;
  return (
    <button type="button" disabled={disabled} onClick={onClick} {...rest}
      style={{ display: full ? 'flex' : 'inline-flex', width: full ? '100%' : undefined, alignItems: 'center', justifyContent: 'center', gap: 8,
        height: s.h, padding: '0 ' + s.px + 'px', border: 0, borderRadius: 'var(--radius-md)', cursor: disabled ? 'default' : 'pointer',
        font: '600 ' + s.fs + 'px var(--font-ui)', opacity: disabled ? 0.4 : 1, whiteSpace: 'nowrap',
        transition: 'transform var(--dur-fast) var(--ease-out)', ...(VARIANTS[variant] || VARIANTS.primary), ...style }}>
      {icon ? <Icon name={icon} size={s.fs + 3} /> : null}
      {children}
    </button>
  );
}
