import React from 'react';
import { Icon } from '../core/Icon.jsx';

export function NavRail({ items = [], active, onNav, onLog, style }) {
  return (
    <nav style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: 88, flex: 'none', padding: '20px 0', boxSizing: 'border-box',
      background: 'var(--surface-1)', borderRight: '1px solid var(--border)', ...style }}>
      <div style={{ font: '400 40px/1 var(--font-fat)', color: 'var(--accent)', transform: 'rotate(-6deg)', marginBottom: 12 }}>m</div>
      <button type="button" aria-label="Log something" onClick={onLog} style={{ width: 52, height: 52, border: 0, borderRadius: '50%', background: 'var(--accent)', color: 'var(--on-accent)',
        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Icon name="plus" size={26} /></button>
      {items.map((it) => (
        <button key={it.id} type="button" aria-current={it.id === active ? 'page' : undefined} onClick={() => onNav && onNav(it.id)}
          style={{ width: 72, minHeight: 60, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, border: 0, borderRadius: 'var(--radius-md)',
            cursor: 'pointer', background: it.id === active ? 'var(--accent-soft)' : 'transparent', color: it.id === active ? 'var(--accent)' : 'var(--text-muted)', font: '600 11px var(--font-ui)' }}>
          <Icon name={it.icon} size={22} />{it.label}
        </button>
      ))}
    </nav>
  );
}
