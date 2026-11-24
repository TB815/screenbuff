import React from 'react';

export function Sticker({ children, tilt = 4, tone = 'marigold', size = 'md', style }) {
  const accent = tone === 'accent';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', padding: size === 'sm' ? '5px 9px' : '7px 12px', borderRadius: 'var(--radius-pill)',
      background: accent ? 'var(--accent)' : 'var(--sticker)', color: accent ? 'var(--on-accent)' : 'var(--on-sticker)',
      font: '700 ' + (size === 'sm' ? 11 : 13) + 'px var(--font-ui)', whiteSpace: 'nowrap', transform: 'rotate(' + tilt + 'deg)', ...style }}>
      {children}
    </span>
  );
}
