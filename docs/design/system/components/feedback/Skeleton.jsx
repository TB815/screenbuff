import React from 'react';

export function Skeleton({ width = '100%', height = 16, radius = 6, poster, style }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = el.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 900, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
    return () => a.cancel();
  }, []);
  return <div ref={ref} aria-hidden="true" style={{ width, height: poster ? undefined : height, aspectRatio: poster ? '2 / 3' : undefined,
    borderRadius: poster ? 'var(--radius-sm)' : radius, background: 'var(--surface-3)', ...style }} />;
}
