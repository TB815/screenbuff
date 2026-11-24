import React from 'react';
import { Icon } from './Icon.jsx';

export function Chip({ selected, icon, children, onClick, style }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 'var(--radius-pill)', cursor: 'pointer',
        border: '1px solid ' + (selected ? 'var(--accent)' : 'var(--border)'), background: selected ? 'var(--accent-soft)' : 'transparent',
        color: selected ? 'var(--accent)' : 'var(--text)', font: '500 13px var(--font-ui)', whiteSpace: 'nowrap', ...style }}>
      {icon ? <Icon name={icon} size={15} /> : null}
      {children}
    </button>
  );
}
