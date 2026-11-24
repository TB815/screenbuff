import React from 'react';

export function EmptyState({ glyph = '0', title, children, action, style }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8, padding: '32px 24px', ...style }}>
      <div aria-hidden="true" style={{ font: '400 88px/1 var(--font-fat)', color: 'var(--surface-3)', transform: 'rotate(-6deg)' }}>{glyph}</div>
      <div style={{ font: '700 20px/1.2 var(--font-display)', color: 'var(--text)', marginTop: 4 }}>{title}</div>
      {children ? <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)', maxWidth: 280, textWrap: 'pretty' }}>{children}</div> : null}
      {action ? <div style={{ marginTop: 12 }}>{action}</div> : null}
    </div>
  );
}
