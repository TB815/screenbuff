import React from 'react';
import { Icon } from './Icon.jsx';

const KINDS = {
  founding: { icon: 'ticket', text: 'Founding member', background: 'var(--sticker)', color: 'var(--on-sticker)' },
  supporter: { icon: 'heart', text: 'Supporter', background: 'var(--accent-soft)', color: 'var(--accent)' },
  verified: { icon: 'badge-check', text: 'Verified creator', background: 'var(--accent)', color: 'var(--on-accent)' },
  imported: { icon: 'download', text: 'Imported', background: 'transparent', color: 'var(--text-muted)', border: '1px dashed var(--border-strong)' },
  film: { text: 'FILM', mono: true, background: 'transparent', color: 'var(--text)', border: '1px dashed var(--border-strong)' },
  tv: { text: 'TV', mono: true, background: 'transparent', color: 'var(--text)', border: '1px dashed var(--border-strong)' },
};

export function Badge({ kind = 'supporter', children, style }) {
  const k = KINDS[kind] || KINDS.supporter;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: 24, padding: '0 8px', boxSizing: 'border-box',
      borderRadius: k.mono ? 'var(--radius-xs)' : 'var(--radius-pill)', background: k.background, color: k.color, border: k.border,
      font: k.mono ? '500 10px var(--font-mono)' : '600 12px var(--font-ui)', letterSpacing: k.mono ? '0.1em' : 0, whiteSpace: 'nowrap', ...style }}>
      {k.icon ? <Icon name={k.icon} size={13} /> : null}
      {children || k.text}
    </span>
  );
}
