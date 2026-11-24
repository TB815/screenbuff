import React from 'react';
import { Button } from '../core/Button.jsx';

export function FollowButton({ following, requested, size = 'sm', onChange, style }) {
  if (requested) return <Button variant="secondary" size={size} disabled style={style}>Requested</Button>;
  return (
    <Button variant={following ? 'secondary' : 'primary'} size={size} icon={following ? 'check' : 'user-plus'} style={style}
      onClick={() => onChange && onChange(!following)}>{following ? 'Following' : 'Follow'}</Button>
  );
}
