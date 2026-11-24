import React from 'react';
import { Avatar } from '../core/Avatar.jsx';
import { Badge } from '../core/Badge.jsx';
import { Icon } from '../core/Icon.jsx';
import { IconButton } from '../core/IconButton.jsx';
import { Sticker } from '../core/Sticker.jsx';
import { RatingDisplay } from './RatingDisplay.jsx';

export function ReviewCard({ author = '', date, title, rating, text, spoiler, imported, likes = 0, comments = 0, liked, sticker, onReport, style }) {
  const [shown, setShown] = React.useState(false);
  const hidden = spoiler && !shown;
  return (
    <article style={{ position: 'relative', background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Avatar name={author} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ font: '600 15px var(--font-ui)', color: 'var(--text)' }}>{author}</div>
          {date ? <div style={{ font: '400 12px var(--font-ui)', color: 'var(--text-muted)' }}>{date}</div> : null}
        </div>
        {imported ? <Badge kind="imported" /> : null}
      </div>
      {title ? <div style={{ font: '700 20px/1.15 var(--font-display)', letterSpacing: '-0.01em', color: 'var(--text)' }}>{title}</div> : null}
      {rating != null ? <RatingDisplay value={rating} showValue /> : null}
      {hidden ? (
        <button type="button" onClick={() => setShown(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 72, padding: '0 16px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-md)',
            background: 'var(--surface-2)', color: 'var(--text)', cursor: 'pointer', font: '600 14px var(--font-ui)', textAlign: 'left' }}>
          <Icon name="eye-off" size={20} />
          <span>Spoilers inside. Tap to read.</span>
        </button>
      ) : (
        <p style={{ margin: 0, font: '400 var(--type-review)/var(--leading-review) var(--font-review)', color: 'var(--text-review)', textWrap: 'pretty' }}>{text}</p>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: -10 }}>
        <IconButton icon="heart" label="Like" count={likes} active={liked} />
        <IconButton icon="message-circle" label="Comments" count={comments} />
        <span style={{ flex: 1 }} />
        {onReport ? <IconButton icon="flag" label="Report" onClick={onReport} /> : null}
        <IconButton icon="share" label="Share" />
      </div>
      {sticker ? <Sticker tilt={4} size="sm" style={{ position: 'absolute', right: 14, top: -10 }}>{sticker}</Sticker> : null}
    </article>
  );
}
