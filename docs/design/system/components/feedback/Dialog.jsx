import React from 'react';
import { Icon } from '../core/Icon.jsx';

export function Dialog({ open = true, title, onClose, width = 480, children, style }) {
  if (!open) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'var(--scrim)' }} />
      <div role="dialog" aria-label={title} style={{ position: 'relative', width: '100%', maxWidth: width, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box',
        background: 'var(--surface-sheet)', color: 'var(--text)', borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-float)', padding: '16px 24px 24px', ...style }}>
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 44, marginBottom: 8 }}>
          <div style={{ flex: 1, font: '700 24px var(--font-display)', letterSpacing: '-0.01em' }}>{title}</div>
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
