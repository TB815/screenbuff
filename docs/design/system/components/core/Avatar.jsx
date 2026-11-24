import React from 'react';

export function Avatar({ name = '', src, size = 40, style }) {
  const initials = name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span role="img" aria-label={name} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, flex: 'none',
      borderRadius: '50%', overflow: 'hidden', background: 'var(--surface-3)', color: 'var(--text)',
      font: '700 ' + Math.round(size * 0.38) + 'px var(--font-display)', ...style }}>
      {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
    </span>
  );
}
