import React from 'react';

export function StatTile({ value, label, tone = 'surface', style }) {
  const t = { surface: ['var(--surface-card)', 'var(--text)', 'var(--text-muted)'], accent: ['var(--accent)', 'var(--on-accent)', 'var(--on-accent)'], sticker: ['var(--sticker)', 'var(--on-sticker)', 'var(--on-sticker)'] }[tone];
  return (
    <div style={{ flex: 1, minWidth: 0, padding: 16, borderRadius: 'var(--radius-lg)', background: t[0], color: t[1], ...style }}>
      <div style={{ font: '400 ' + (String(value).length > 3 ? 30 : 40) + 'px/1 var(--font-fat)', whiteSpace: 'nowrap' }}>{value}</div>
      <div style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: t[2], marginTop: 8 }}>{label}</div>
    </div>
  );
}
