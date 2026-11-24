function ReportSheet({ author, onClose, onSend }) {
  const { Sheet, RadioRow, TextArea, Button } = window.Marquee;
  const [reason, setReason] = React.useState(null);
  const [note, setNote] = React.useState('');
  const first = author.split(' ')[0];
  const reasons = [['spoiler', 'Spoilers without a warning'], ['hate', 'Harassment or hate'], ['spam', 'Spam or self-promotion'], ['other', 'Something else']];
  return (
    <Sheet title="Report this review" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div role="radiogroup">{reasons.map(([id, label]) => <RadioRow key={id} label={label} checked={reason === id} onChange={() => setReason(id)} />)}</div>
        {reason ? <TextArea rows={2} placeholder="Anything we should know? (optional)" value={note} onChange={setNote} /> : null}
        <Button full size="lg" disabled={!reason} onClick={() => onSend('Thanks. We\'ll take a look.')}>Send report</Button>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" icon="volume-x" style={{ flex: 1 }} onClick={() => onSend(first + ' muted')}>Mute {first}</Button>
          <Button variant="secondary" icon="ban" style={{ flex: 1 }} onClick={() => onSend(first + ' blocked')}>Block {first}</Button>
        </div>
      </div>
    </Sheet>
  );
}
window.ReportSheet = ReportSheet;
