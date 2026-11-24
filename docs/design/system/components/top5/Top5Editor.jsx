import React from 'react';
import { Icon } from '../core/Icon.jsx';

const TILTS = [-6, 4, -3, 5, -4];
const btn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 44, border: 0, borderRadius: 'var(--radius-pill)',
  background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' };

export function Top5Editor({ episodes = [], onChange, onAdd, style }) {
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= episodes.length) return;
    const next = episodes.slice();
    const t = next[i]; next[i] = next[j]; next[j] = t;
    onChange && onChange(next);
  };
  const remove = (i) => onChange && onChange(episodes.filter((_, k) => k !== i));
  const note = (i, v) => onChange && onChange(episodes.map((e, k) => (k === i ? { ...e, note: v } : e)));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...style }}>
      {[0, 1, 2, 3, 4].map((i) => {
        const ep = episodes[i];
        const num = (
          <div style={{ font: '400 40px/1 var(--font-fat)', width: 32, flex: 'none', textAlign: 'center', transform: 'rotate(' + TILTS[i] + 'deg)',
            color: !ep ? 'var(--surface-3)' : i === 0 ? 'var(--sticker)' : 'var(--accent)' }}>{i + 1}</div>
        );
        if (!ep) {
          return (
            <button key={i} type="button" onClick={() => onAdd && onAdd(i)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '0 12px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-md)',
                background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', font: '500 15px var(--font-ui)', textAlign: 'left' }}>
              {num}<span style={{ flex: 1 }}>{i === episodes.length ? 'Pick your number ' + (i + 1) : ''}</span>
              {i === episodes.length ? <Icon name="plus" size={20} /> : null}
            </button>
          );
        }
        return (
          <div key={ep.code + ep.title} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 2px 8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--surface-2)' }}>
            {num}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ font: '600 15px/1.3 var(--font-ui)', color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ep.title}</div>
              <div style={{ font: '500 11px var(--font-mono)', color: 'var(--text-muted)', marginTop: 2 }}>{ep.code}</div>
              <input value={ep.note || ''} placeholder="Add a note (optional)" onChange={(e) => note(i, e.target.value)}
                style={{ width: '100%', border: 0, outline: 0, padding: '2px 0', background: 'transparent', color: 'var(--text-soft)', font: 'italic 400 14px var(--font-review)' }} />
            </div>
            <div style={{ display: 'flex' }}>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} style={{ ...btn, opacity: i === 0 ? 0.3 : 1 }}><Icon name="chevron-up" /></button>
              <button type="button" aria-label="Move down" disabled={i === episodes.length - 1} onClick={() => move(i, 1)} style={{ ...btn, opacity: i === episodes.length - 1 ? 0.3 : 1 }}><Icon name="chevron-down" /></button>
              <button type="button" aria-label="Remove" onClick={() => remove(i)} style={btn}><Icon name="x" /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
