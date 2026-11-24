import React from 'react';

export function Tabs({ items = [], value, onChange, style }) {
  return (
    <div role="tablist" style={{ display: 'flex', gap: 20, borderBottom: '1px solid var(--border)', ...style }}>
      {items.map((it) => {
        const on = it === value;
        return (
          <button key={it} role="tab" aria-selected={on} type="button" onClick={() => onChange && onChange(it)}
            style={{ height: 44, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', marginBottom: -1,
              borderBottom: '2px solid ' + (on ? 'var(--accent)' : 'transparent'), color: on ? 'var(--text)' : 'var(--text-muted)',
              font: '600 15px var(--font-ui)', whiteSpace: 'nowrap' }}>{it}</button>
        );
      })}
    </div>
  );
}
