import React from 'react';
import { Sticker } from '../core/Sticker.jsx';

const TILTS = [-6, 4, -3, 5, -4];

export function BestEpisodesList({ show, total, episodes = [], style }) {
  return (
    <section style={{ position: 'relative', background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div>
        <div style={{ font: '700 20px/1.15 var(--font-display)', letterSpacing: '-0.01em', color: 'var(--text)' }}>Fans ranked these the best</div>
        <div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)', marginTop: 2 }}>
          {(show ? show + ' · ' : '') + (total ? 'from ' + total + ' Top 5s' : '')}
        </div>
      </div>
      {episodes.slice(0, 5).map((ep, i) => (
        <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <div style={{ font: '400 44px/1 var(--font-fat)', width: 34, flex: 'none', textAlign: 'center',
            color: i === 0 ? 'var(--sticker)' : 'var(--accent)', transform: 'rotate(' + TILTS[i] + 'deg)' }}>{i + 1}</div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ flex: 1, font: '600 15px/1.3 var(--font-ui)', color: 'var(--text)' }}>{ep.title}</span>
              <span style={{ font: '500 11px var(--font-mono)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{ep.code}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--surface-3)' }}>
                <div style={{ width: ep.share + '%', height: '100%', borderRadius: 3, background: i === 0 ? 'var(--sticker)' : 'var(--accent)' }} />
              </div>
              <span style={{ font: '500 12px var(--font-ui)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>in {ep.share}% of Top 5s</span>
            </div>
          </div>
        </div>
      ))}
      <Sticker tilt={5} size="sm" style={{ position: 'absolute', right: 14, top: -10 }}>fan-ranked</Sticker>
    </section>
  );
}
