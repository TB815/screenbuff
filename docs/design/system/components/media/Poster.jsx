import React from 'react';

const WIDTHS = { sm: 88, md: 120, lg: 180 };

export function Poster({ title, kind = 'film', meta, color = '#E8DCC2', ink = '#171615', size = 'md', width, tilt = 0, src, style }) {
  const w = width || WIDTHS[size] || WIDTHS.md;
  const label = meta || (kind === 'tv' ? 'TV' : 'FILM');
  const longest = String(title || '').split(/\s+/).reduce((m, s) => Math.max(m, s.length), 0);
  const titleSize = Math.round(w * Math.min(0.2, 1.34 / Math.max(longest, 1)));
  return (
    <div role="img" aria-label={title + ' (' + (kind === 'tv' ? 'TV show' : 'film') + ') poster'}
      style={{ position: 'relative', width: w, height: w * 1.5, flex: 'none', boxSizing: 'border-box', overflow: 'hidden', borderRadius: 'var(--radius-sm)',
        background: color, color: ink, boxShadow: 'inset 0 0 0 1px rgba(23, 22, 21, 0.14)', padding: Math.round(w * 0.1), display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        transform: tilt ? 'rotate(' + tilt + 'deg)' : undefined, ...style }}>
      {src ? <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
      {src ? null : <div style={{ font: '800 ' + titleSize + 'px/0.98 var(--font-display)', letterSpacing: '-0.02em', textTransform: 'lowercase' }}>{title}</div>}
      <div style={{ position: 'relative', alignSelf: 'flex-start', font: '500 ' + Math.max(8, Math.round(w * 0.08)) + 'px var(--font-mono)', letterSpacing: '0.08em',
        background: src ? 'var(--poster-protect)' : 'transparent', color: src ? '#F2EEE6' : ink, padding: src ? '3px 5px' : 0, borderRadius: 4 }}>{label}</div>
    </div>
  );
}
