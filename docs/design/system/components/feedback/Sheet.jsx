import React from 'react';
import { Icon } from '../core/Icon.jsx';

export function Sheet({ open = true, title, onClose, children, style }) {
  if (!open) return null;
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'var(--scrim)' }} />
      <div role="dialog" aria-label={title} style={{ position: 'relative', maxHeight: '92%', overflowY: 'auto', background: 'var(--surface-sheet)', color: 'var(--text)',
        borderRadius: 'var(--radius-xl) var(--radius-xl) 0 0', boxShadow: 'var(--shadow-sheet)', padding: '8px 16px 24px', ...style }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--border-strong)', margin: '0 auto 8px' }} />
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 44 }}>
          <div style={{ flex: 1, font: '700 20px var(--font-display)', letterSpacing: '-0.01em' }}>{title}</div>
          {onClose ? (
            <button type="button" aria-label="Close" onClick={onClose} style={{ width: 44, height: 44, marginRight: -10, border: 0, background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <Icon name="x" />
            </button>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
