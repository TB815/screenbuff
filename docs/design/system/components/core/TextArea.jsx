import React from 'react';

export function TextArea({ value, onChange, placeholder, rows = 4, review, style, ...rest }) {
  return (
    <textarea value={value} rows={rows} placeholder={placeholder} onChange={(e) => onChange && onChange(e.target.value)} {...rest}
      style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 14, borderRadius: 'var(--radius-md)', resize: 'vertical', outline: 0,
        background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--text)',
        font: review ? '400 17px/1.6 var(--font-review)' : '400 15px/1.5 var(--font-ui)', ...style }} />
  );
}
