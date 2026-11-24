import React from 'react';
import { Icon } from './Icon.jsx';

export function Input({ icon, value, onChange, placeholder, style, ...rest }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, padding: '0 14px', borderRadius: 'var(--radius-md)',
      background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--text-muted)', ...style }}>
      {icon ? <Icon name={icon} size={18} /> : null}
      <input value={value} placeholder={placeholder} onChange={(e) => onChange && onChange(e.target.value)} {...rest}
        style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', color: 'var(--text)', font: '400 15px var(--font-ui)' }} />
    </label>
  );
}
