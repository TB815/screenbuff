import React from 'react';

const TILTS = [-6, 4, -3, 5, -4];

export function Top5List({ show, by, episodes = [], style }) {
  return (
    <section style={{ background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, ...style }}>
      <div style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
        {(by ? by + '’s' : 'Your') + ' top 5 episodes' + (show ? ' · ' + show : '')}
      </div>
      {episodes.slice(0, 5).map((ep, i) => (
        <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'center', minHeight: 44 }}>
          <div aria-label={'Number ' + (i + 1)} style={{ font: '400 44px/1 var(--font-fat)', width: 34, flex: 'none', textAlign: 'center',
            color: i === 0 ? 'var(--sticker)' : 'var(--accent)', transform: 'rotate(' + TILTS[i] + 'deg)' }}>{i + 1}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: (i === 0 ? '600' : '500') + ' 15px/1.3 var(--font-ui)', color: 'var(--text)' }}>{ep.title}</div>
            {ep.note ? <div style={{ font: 'italic 400 14px/1.4 var(--font-review)', color: 'var(--text-muted)' }}>{ep.note}</div> : null}
          </div>
          <div style={{ font: '500 11px var(--font-mono)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{ep.code}</div>
        </div>
      ))}
    </section>
  );
}
