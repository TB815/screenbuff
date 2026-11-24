import React from 'react';

export function RatingInput({ value = 0, onChange, size = 40, style }) {
  const ref = React.useRef(null);
  const drag = React.useRef(false);
  const set = (e) => {
    const r = ref.current.getBoundingClientRect();
    const v = Math.min(5, Math.max(0.5, Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2));
    if (v !== value && onChange) onChange(v);
  };
  const key = (e) => {
    if (!onChange) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(5, value + 0.5));
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(0.5, value - 0.5));
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, ...style }}>
      <div ref={ref} role="slider" tabIndex={0} aria-label="Your rating" aria-valuemin={0.5} aria-valuemax={5} aria-valuenow={value} onKeyDown={key}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
        onPointerMove={(e) => { if (drag.current) set(e); }}
        onPointerUp={() => { drag.current = false; }}
        style={{ position: 'relative', fontSize: size, lineHeight: 1.1, letterSpacing: 4, color: 'var(--rating-empty)', cursor: 'pointer',
          userSelect: 'none', touchAction: 'none', whiteSpace: 'nowrap', outline: 0 }}>
        ★★★★★
        <span style={{ position: 'absolute', left: 0, top: 0, width: (value / 5) * 100 + '%', overflow: 'hidden', color: 'var(--rating)', pointerEvents: 'none' }}>★★★★★</span>
      </div>
      <div style={{ font: '400 ' + Math.round(size * 0.8) + 'px/1 var(--font-fat)', color: value ? 'var(--text)' : 'var(--text-muted)', minWidth: size * 1.1,
        transform: 'rotate(-4deg)' }}>{value ? value.toFixed(1) : '–'}</div>
    </div>
  );
}
