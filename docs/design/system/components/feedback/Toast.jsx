import React from 'react';
import { Icon } from '../core/Icon.jsx';

export function Toast({ icon = 'check', children, action, onAction, style }) {
  return (
    <div role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '0 16px', borderRadius: 'var(--radius-pill)',
      background: 'var(--text)', color: 'var(--bg)', boxShadow: 'var(--shadow-float)', font: '600 14px var(--font-ui)', ...style }}>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
      {action ? (
        <button type="button" onClick={onAction} style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', font: '700 14px var(--font-ui)',
          textDecoration: 'underline', padding: '12px 0 12px 6px' }}>{action}</button>
      ) : null}
    </div>
  );
}
