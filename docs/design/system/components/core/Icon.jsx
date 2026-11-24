import React from 'react';

export function Icon({ name, size = 20, color = 'currentColor', label, style }) {
  const url = 'url(https://unpkg.com/lucide-static@latest/icons/' + name + '.svg)';
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ display: 'inline-block', width: size, height: size, flex: 'none', background: color,
        WebkitMask: url + ' center / contain no-repeat', mask: url + ' center / contain no-repeat', ...style }} />
  );
}
