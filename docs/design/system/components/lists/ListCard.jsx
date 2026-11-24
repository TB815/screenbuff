import React from 'react';

export function ListCard({ title, by, count, posters = [], onClick, style }) {
  return (
    <button type="button" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 16, width: '100%', padding: 14, border: 0, borderRadius: 'var(--radius-lg)',
      background: 'var(--surface-card)', color: 'var(--text)', cursor: onClick ? 'pointer' : 'default', textAlign: 'left', ...style }}>
      <span style={{ display: 'flex', flex: 'none', paddingLeft: 14 }}>
        {posters.slice(0, 4).map((p, i) => (
          <span key={i} style={{ width: 44, height: 66, marginLeft: -14, borderRadius: 6, background: p.color || 'var(--surface-3)', boxShadow: '0 0 0 2px var(--surface-card)',
            transform: 'rotate(' + [-4, 2, -2, 4][i] + 'deg)' }} />
        ))}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', font: '700 17px/1.2 var(--font-display)' }}>{title}</span>
        <span style={{ display: 'block', font: '400 13px var(--font-ui)', color: 'var(--text-muted)', marginTop: 4 }}>{[by, count].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  );
}
