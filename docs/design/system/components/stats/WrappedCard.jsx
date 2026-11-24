import React from 'react';
import { Sticker } from '../core/Sticker.jsx';

export function WrappedCard({ tone = 'accent', overline, value, label, sticker, children, style }) {
  const t = { accent: ['var(--accent)', 'var(--on-accent)'], sticker: ['var(--sticker)', 'var(--on-sticker)'], surface: ['var(--surface-1)', 'var(--text)'] }[tone];
  const len = String(value || '').length;
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16, boxSizing: 'border-box', minHeight: 360, padding: 32,
      borderRadius: 'var(--radius-xl)', background: t[0], color: t[1], overflow: 'hidden', ...style }}>
      {overline ? <div style={{ font: '500 12px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{overline}</div> : null}
      {value ? <div style={{ font: '400 ' + (len > 8 ? 40 : len > 5 ? 56 : len > 3 ? 72 : 112) + 'px/0.95 var(--font-fat)', whiteSpace: 'nowrap', transform: 'rotate(-4deg)', transformOrigin: 'left center' }}>{value}</div> : null}
      {label ? <div style={{ font: '700 28px/1.15 var(--font-display)', letterSpacing: '-0.02em', textWrap: 'pretty' }}>{label}</div> : null}
      {children}
      {sticker ? <Sticker tone={tone === 'sticker' ? 'accent' : 'marigold'} tilt={5} style={{ position: 'absolute', right: 24, top: 28 }}>{sticker}</Sticker> : null}
    </div>
  );
}
