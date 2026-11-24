import React from 'react';

export function RadioRow({ label, description, checked, onChange, style }) {
  return (
    <button type="button" role="radio" aria-checked={!!checked} onClick={() => onChange && onChange(true)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 52, padding: '8px 0', border: 0, borderBottom: '1px solid var(--border)',
        background: 'transparent', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', ...style }}>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', font: '500 15px/1.3 var(--font-ui)' }}>{label}</span>
        {description ? <span style={{ display: 'block', font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 2 }}>{description}</span> : null}
      </span>
      <span style={{ width: 22, height: 22, flex: 'none', boxSizing: 'border-box', borderRadius: '50%', border: '2px solid ' + (checked ? 'var(--accent)' : 'var(--border-strong)'),
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent)' }} /> : null}
      </span>
    </button>
  );
}
