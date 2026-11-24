import React from 'react';

export function BarList({ items = [], style }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, ...style }}>
      {items.map((it, i) => (
        <div key={it.label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 84, flex: 'none', font: '500 13px var(--font-ui)', color: 'var(--text)' }}>{it.label}</span>
          <span style={{ flex: 1, height: 10, borderRadius: 5, background: 'var(--surface-3)' }}>
            <span style={{ display: 'block', width: (it.value / max) * 100 + '%', height: '100%', borderRadius: 5, background: i === 0 ? 'var(--sticker)' : 'var(--accent)' }} />
          </span>
          <span style={{ width: 32, flex: 'none', textAlign: 'right', font: '500 11px var(--font-mono)', color: 'var(--text-muted)' }}>{it.value}</span>
        </div>
      ))}
    </div>
  );
}
