import React from 'react';

export function ProviderChip({ name = '', note, style }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, height: 44, padding: '0 14px 0 6px', borderRadius: 'var(--radius-md)',
      background: 'var(--surface-2)', color: 'var(--text)', whiteSpace: 'nowrap', ...style }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 8,
        background: 'var(--surface-3)', font: '800 14px var(--font-display)' }}>{name.slice(0, 1)}</span>
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ font: '600 13px var(--font-ui)' }}>{name}</span>
        {note ? <span style={{ font: '400 11px var(--font-ui)', color: 'var(--text-muted)' }}>{note}</span> : null}
      </span>
    </span>
  );
}
