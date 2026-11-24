import React from 'react';
import { Icon } from './Icon.jsx';

export function IconButton({ icon, label, active, count, size = 44, onClick, style }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onClick}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: size, height: size, padding: count != null ? '0 10px' : 0,
        border: 0, borderRadius: 'var(--radius-pill)', background: 'transparent', cursor: 'pointer',
        color: active ? 'var(--accent)' : 'var(--text-muted)', font: '600 13px var(--font-ui)', ...style }}>
      <Icon name={icon} size={20} />
      {count != null ? <span>{count}</span> : null}
    </button>
  );
}
