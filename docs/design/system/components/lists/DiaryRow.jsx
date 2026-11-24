import React from 'react';
import { Icon } from '../core/Icon.jsx';
import { RatingDisplay } from '../media/RatingDisplay.jsx';

export function DiaryRow({ day, weekday, title, kind = 'film', rating, rewatch, review, poster, onClick, style }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, padding: '8px 0', borderBottom: '1px solid var(--border)', cursor: onClick ? 'pointer' : 'default', ...style }}>
      <div style={{ width: 40, flex: 'none', textAlign: 'center' }}>
        <div style={{ font: '400 28px/1 var(--font-fat)', color: 'var(--text)' }}>{day}</div>
        {weekday ? <div style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 3 }}>{weekday}</div> : null}
      </div>
      {poster || null}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: '600 15px/1.3 var(--font-ui)', color: 'var(--text)' }}>{title}
          <span style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', color: 'var(--text-muted)', marginLeft: 8 }}>{kind === 'tv' ? 'TV' : 'FILM'}</span></div>
        {rating != null ? <RatingDisplay value={rating} size={13} style={{ marginTop: 4 }} /> : null}
      </div>
      <div style={{ display: 'flex', gap: 8, color: 'var(--text-muted)' }}>
        {rewatch ? <Icon name="repeat" size={16} label="Rewatch" /> : null}
        {review ? <Icon name="align-left" size={16} label="Has review" /> : null}
      </div>
    </div>
  );
}
