import React from 'react';

export function RatingDisplay({ value = 0, size = 18, count, showValue, style }) {
  return (
    <span role="img" aria-label={value + ' out of 5 stars'} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, ...style }}>
      <span style={{ position: 'relative', display: 'inline-block', fontSize: size, lineHeight: 1, letterSpacing: 2, color: 'var(--rating-empty)', whiteSpace: 'nowrap' }}>
        ★★★★★
        <span style={{ position: 'absolute', left: 0, top: 0, width: (value / 5) * 100 + '%', overflow: 'hidden', color: 'var(--rating)' }}>★★★★★</span>
      </span>
      {showValue || count ? (
        <span style={{ font: '500 13px var(--font-ui)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {showValue ? value.toFixed(1) : null}{showValue && count ? ' · ' : null}{count || null}
        </span>
      ) : null}
    </span>
  );
}
