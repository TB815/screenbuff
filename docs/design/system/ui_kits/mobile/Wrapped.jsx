// Year-in-review: story-style, tap right to advance, tap left to go back.
function Wrapped({ onClose, onShare }) {
  const { WrappedCard, Button, Icon } = window.Marquee;
  const [i, setI] = React.useState(0);
  const slides = [
    { tone: 'accent', overline: 'Your 2026', value: '245', label: 'movies and shows logged', sticker: 'top 4%' },
    { tone: 'surface', overline: 'Time in the dark', value: '412h', label: 'That is seventeen full days. No notes.' },
    { tone: 'sticker', overline: 'Your top genre', value: 'comedy', label: '64 of them. You like to laugh.' },
    { tone: 'surface', overline: 'Your #1 episode', value: 'S2 E7', label: 'The Lighthouse Keeper, Harbor Lights', sticker: 'fan favorite' },
    { tone: 'accent', overline: 'That was your year', value: 'encore', label: 'Share it, then go watch something.', last: true },
  ];
  const s = slides[i];
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 25, background: 'var(--bg)', display: 'flex', flexDirection: 'column', padding: '56px 12px 20px', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px 12px' }}>
        <div style={{ flex: 1, display: 'flex', gap: 4 }}>
          {slides.map((_, k) => <span key={k} style={{ flex: 1, height: 4, borderRadius: 2, background: k <= i ? 'var(--text)' : 'var(--surface-3)' }} />)}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} style={{ width: 44, height: 44, marginRight: -8, border: 0, background: 'transparent', color: 'var(--text)', cursor: 'pointer' }}><Icon name="x" /></button>
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
        <WrappedCard key={i} tone={s.tone} overline={s.overline} value={s.value} label={s.label} sticker={s.sticker} style={{ flex: 1 }}>
          {s.last ? <div style={{ position: 'relative', zIndex: 2, marginTop: 12 }}><Button variant="secondary" icon="share" onClick={onShare}>Share your Wrapped</Button></div> : null}
        </WrappedCard>
        <button type="button" aria-label="Previous" onClick={() => setI(Math.max(0, i - 1))} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '35%', border: 0, background: 'transparent', cursor: 'pointer', zIndex: 1 }} />
        <button type="button" aria-label="Next" onClick={() => (i === slides.length - 1 ? onClose() : setI(i + 1))} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '65%', border: 0, background: 'transparent', cursor: 'pointer', zIndex: 1 }} />
      </div>
      <div style={{ textAlign: 'center', font: '500 12px var(--font-ui)', color: 'var(--text-muted)', paddingTop: 12 }}>Tap to continue</div>
    </div>
  );
}
window.Wrapped = Wrapped;
