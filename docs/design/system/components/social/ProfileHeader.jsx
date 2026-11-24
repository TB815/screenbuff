import React from 'react';
import { Avatar } from '../core/Avatar.jsx';
import { Badge } from '../core/Badge.jsx';
import { Icon } from '../core/Icon.jsx';
import { FollowButton } from './FollowButton.jsx';

export function ProfileHeader({ name = '', handle, bio, badges = [], stats = [], isSelf, isPrivate, following, onFollow, style }) {
  return (
    <header style={{ display: 'flex', flexDirection: 'column', gap: 14, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Avatar name={name} size={72} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, font: '700 24px/1.1 var(--font-display)', letterSpacing: '-0.01em', color: 'var(--text)' }}>
            {name}{isPrivate ? <Icon name="lock" size={16} color="var(--text-muted)" label="Private account" /> : null}
          </div>
          {handle ? <div style={{ font: '400 14px var(--font-ui)', color: 'var(--text-muted)', marginTop: 2 }}>@{handle}</div> : null}
        </div>
        {isSelf ? null : <FollowButton following={following} onChange={onFollow} />}
      </div>
      {badges.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{badges.map((b) => <Badge key={b} kind={b} />)}</div> : null}
      {bio ? <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-soft)', textWrap: 'pretty' }}>{bio}</div> : null}
      {stats.length ? (
        <div style={{ display: 'flex', gap: 24 }}>
          {stats.map((s) => (
            <div key={s.label}>
              <div style={{ font: '400 28px/1 var(--font-fat)', color: 'var(--text)' }}>{s.value}</div>
              <div style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 4 }}>{s.label}</div>
            </div>
          ))}
        </div>
      ) : null}
    </header>
  );
}
