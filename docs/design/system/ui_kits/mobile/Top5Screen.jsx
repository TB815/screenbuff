function Top5Screen({ show, picks, onChange, onBack, onDone }) {
  const { Top5Editor, Button, Sheet } = window.Marquee;
  const [picking, setPicking] = React.useState(false);
  const left = window.MQ.episodes.filter((e) => !picks.some((p) => p.code === e.code));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TopBar title="Your Top 5" onBack={onBack} />
      <div style={{ padding: '0 16px 24px', flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)' }}>Rank your five favorite episodes of <span style={{ color: 'var(--text)', fontWeight: 600 }}>{show.title}</span>.</div>
        <Top5Editor episodes={picks} onChange={onChange} onAdd={() => setPicking(true)} />
        <span style={{ flex: 1 }} />
        <Button full size="lg" disabled={!picks.length} onClick={onDone}>{picks.length < 5 ? 'Save ' + picks.length + ' of 5' : 'Save my Top 5'}</Button>
      </div>
      {picking ? (
        <Sheet title="Pick an episode" onClose={() => setPicking(false)}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {left.map((e) => (
              <button key={e.code} type="button" onClick={() => { onChange(picks.concat(e)); setPicking(false); }}
                style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: 0, border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ font: '500 11px var(--font-mono)', color: 'var(--text-muted)', width: 52 }}>{e.code}</span>
                <span style={{ font: '500 15px var(--font-ui)' }}>{e.title}</span>
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
window.Top5Screen = Top5Screen;
