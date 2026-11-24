import React from 'react';

export function SegmentedControl({ options = [], value, onChange, style }) {
  return (
    <div role="radiogroup" style={{ display: 'flex', padding: 3, gap: 2, borderRadius: 'var(--radius-md)', background: 'var(--surface-3)', ...style }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <button key={o} role="radio" aria-checked={on} type="button" onClick={() => onChange && onChange(o)}
            style={{ flex: 1, height: 38, border: 0, borderRadius: 9, cursor: 'pointer', background: on ? 'var(--bg)' : 'transparent',
              color: on ? 'var(--text)' : 'var(--text-muted)', font: '600 13px var(--font-ui)', whiteSpace: 'nowrap' }}>{o}</button>
        );
      })}
    </div>
  );
}
