import React from 'react';

export function Switch({ checked, onChange, label, style }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, cursor: 'pointer',
      font: '500 15px var(--font-ui)', color: 'var(--text)', ...style }}>
      {label ? <span>{label}</span> : null}
      <button type="button" role="switch" aria-checked={!!checked} onClick={() => onChange && onChange(!checked)}
        style={{ position: 'relative', width: 52, height: 32, flex: 'none', border: 0, borderRadius: 'var(--radius-pill)', cursor: 'pointer',
          background: checked ? 'var(--accent)' : 'var(--surface-3)', transition: 'background var(--dur-base) var(--ease-out)' }}>
        <span style={{ position: 'absolute', top: 3, left: checked ? 23 : 3, width: 26, height: 26, borderRadius: '50%',
          background: checked ? 'var(--on-accent)' : 'var(--text)', transition: 'left var(--dur-base) var(--ease-out)' }} />
      </button>
    </label>
  );
}
