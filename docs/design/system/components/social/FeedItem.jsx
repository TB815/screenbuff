import React from 'react';
import { Avatar } from '../core/Avatar.jsx';
import { RatingDisplay } from '../media/RatingDisplay.jsx';

const VERBS = { logged: 'watched', reviewed: 'reviewed', ranked: 'ranked their Top 5 for', listed: 'made a list', liked: 'liked a review of' };

export function FeedItem({ user = '', verb = 'logged', title, rating, time, poster, children, style }) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '14px 0', borderBottom: '1px solid var(--border)', ...style }}>
      <Avatar name={user} size={40} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ font: '400 15px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>
          <span style={{ fontWeight: 600, color: 'var(--text)' }}>{user}</span> {VERBS[verb] || verb}{' '}
          {title ? <span style={{ fontWeight: 600, color: 'var(--text)' }}>{title}</span> : null}
          {time ? <span style={{ font: '400 12px var(--font-ui)', marginLeft: 8, whiteSpace: 'nowrap' }}>{time}</span> : null}
        </div>
        {rating != null ? <RatingDisplay value={rating} size={14} /> : null}
        {children}
      </div>
      {poster || null}
    </div>
  );
}
