import React from 'react';

export function RatingHistogram({ counts = [], height = 88, style }) {
  const max = Math.max(1, ...counts);
  const top = counts.indexOf(max);
  return (
    <div role="img" aria-label="Rating distribution" style={{ ...style }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height }}>
        {counts.map((c, i) => (
          <div key={i} title={(i + 1) / 2 + ' stars: ' + c} style={{ flex: 1, height: Math.max(4, (c / max) * 100) + '%', borderRadius: 4, background: i === top ? 'var(--sticker)' : 'var(--accent)' }} />
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, font: '500 11px var(--font-mono)', color: 'var(--text-muted)' }}><span>0.5</span><span>5.0</span></div>
    </div>
  );
}
