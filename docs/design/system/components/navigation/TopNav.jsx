import React from 'react';
import { Button } from '../core/Button.jsx';
import { Avatar } from '../core/Avatar.jsx';
import { Input } from '../core/Input.jsx';

export function TopNav({ items = [], active, onNav, onLog, user, query, onQuery, style }) {
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 24, height: 72, padding: '0 32px', boxSizing: 'border-box', background: 'var(--bg)', borderBottom: '1px solid var(--border)', ...style }}>
      <button type="button" onClick={() => onNav && onNav(items[0])} style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer',
        font: '400 32px/1 var(--font-fat)', color: 'var(--accent)', transform: 'rotate(-3deg)' }}>marquee</button>
      <nav style={{ display: 'flex', gap: 20 }}>
        {items.map((it) => (
          <button key={it} type="button" aria-current={it === active ? 'page' : undefined} onClick={() => onNav && onNav(it)}
            style={{ height: 44, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', font: '600 15px var(--font-ui)', whiteSpace: 'nowrap',
              color: it === active ? 'var(--text)' : 'var(--text-muted)' }}>{it}</button>
        ))}
      </nav>
      <span style={{ flex: 1 }} />
      <Input icon="search" placeholder="Find a movie or show" value={query} onChange={onQuery} style={{ width: 280, height: 44 }} />
      <Button icon="plus" onClick={onLog}>Log</Button>
      {user ? <Avatar name={user} size={36} /> : null}
    </header>
  );
}
