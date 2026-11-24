import React from 'react';

export function CoachMark({ title, children, action = 'Got it', onDismiss, arrow = 'top', style }) {
  const tip = { position: 'absolute', left: 28, width: 14, height: 14, background: 'var(--accent)', transform: 'rotate(45deg)', borderRadius: 2 };
  return (
    <div role="note" style={{ position: 'relative', maxWidth: 300, padding: 16, borderRadius: 'var(--radius-lg)', background: 'var(--accent)', color: 'var(--on-accent)',
      boxShadow: 'var(--shadow-float)', ...style }}>
      {arrow === 'top' ? <span style={{ ...tip, top: -6 }} /> : null}
      {arrow === 'bottom' ? <span style={{ ...tip, bottom: -6 }} /> : null}
      <div style={{ position: 'relative', font: '700 17px/1.2 var(--font-display)' }}>{title}</div>
      <div style={{ position: 'relative', font: '400 14px/1.45 var(--font-ui)', marginTop: 4, textWrap: 'pretty' }}>{children}</div>
      <button type="button" onClick={onDismiss} style={{ position: 'relative', marginTop: 12, height: 36, padding: '0 14px', border: 0, borderRadius: 'var(--radius-md)',
        background: 'var(--on-accent)', color: 'var(--accent)', cursor: 'pointer', font: '700 13px var(--font-ui)' }}>{action}</button>
    </div>
  );
}
