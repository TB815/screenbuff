function LogSheet({ item, initial, onClose, onSave }) {
  const { Sheet, Poster, RatingInput, TextArea, Switch, Button } = window.Marquee;
  const [rating, setRating] = React.useState(initial || 0);
  const [text, setText] = React.useState('');
  const [spoiler, setSpoiler] = React.useState(false);
  return (
    <Sheet title="What did you think?" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Poster title={item.title} kind={item.kind} meta={item.kind === 'tv' ? 'TV' : 'FILM'} color={item.color} ink={item.ink} width={48} />
          <div>
            <div style={{ font: '700 17px var(--font-display)' }}>{item.title}</div>
            <div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)' }}>{item.sub}</div>
          </div>
        </div>
        <RatingInput value={rating} onChange={setRating} />
        <TextArea review rows={3} placeholder="Add a review (optional)" value={text} onChange={setText} />
        {text ? <Switch label="Contains spoilers" checked={spoiler} onChange={setSpoiler} /> : null}
        <Button full size="lg" disabled={!rating} onClick={() => onSave(rating)}>Save</Button>
      </div>
    </Sheet>
  );
}
window.LogSheet = LogSheet;
