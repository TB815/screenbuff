// First-time experience: welcome → favorites → services → import (skippable) → Home. Under a minute.
function Onboarding({ onDone }) {
  const { Button, Sticker, Chip, Icon } = window.Marquee;
  const [step, setStep] = React.useState(0);
  const [favs, setFavs] = React.useState([]);
  const [svc, setSvc] = React.useState([]);
  const T = Object.values(window.MQ.titles).slice(0, 9);
  const toggle = (list, set, v) => set(list.includes(v) ? list.filter((x) => x !== v) : list.concat(v));
  const next = () => (step === 3 ? onDone(favs.length) : setStep(step + 1));
  const h = { margin: 0, font: '800 32px/1.05 var(--font-display)', letterSpacing: '-0.02em', textWrap: 'pretty' };
  const p = { margin: '8px 0 0', font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)', textWrap: 'pretty' };
  if (step === 0) {
    return (
      <div style={{ height: '100%', boxSizing: 'border-box', padding: '0 24px 32px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
          <div style={{ position: 'relative', alignSelf: 'flex-start', paddingBottom: 14 }}>
            <div style={{ font: '400 84px/1 var(--font-fat)', color: 'var(--accent)', transform: 'rotate(-3deg)', transformOrigin: 'left center' }}>marquee</div>
            <Sticker tilt={5} style={{ position: 'absolute', right: -8, bottom: -6 }}>movies + tv</Sticker>
          </div>
          <h1 style={{ ...h, fontSize: 36 }}>Log every movie and show. See what everyone thought.</h1>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Button full size="lg" onClick={next}>Continue with Apple</Button>
          <Button full size="lg" variant="secondary" onClick={next}>Continue with Google</Button>
          <Button full variant="ghost" onClick={next}>Use email instead</Button>
        </div>
      </div>
    );
  }
  return (
    <div style={{ height: '100%', boxSizing: 'border-box', padding: '8px 16px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, display: 'flex', gap: 6 }}>
          {[1, 2, 3].map((i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= step ? 'var(--accent)' : 'var(--surface-3)' }} />)}
        </div>
        <button type="button" onClick={next} style={{ height: 44, padding: '0 4px', border: 0, background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', font: '600 15px var(--font-ui)' }}>Skip</button>
      </div>
      {step === 1 ? (
        <React.Fragment>
          <div><h1 style={h}>Tap a few you love</h1><p style={p}>Movies or shows. This helps us find you something good.</p></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, justifyItems: 'center' }}>
            {T.map((t) => {
              const on = favs.includes(t.id);
              return (
                <div key={t.id} style={{ position: 'relative', opacity: favs.length && !on ? 0.55 : 1 }}>
                  <PosterButton item={t} width={108} onOpen={() => toggle(favs, setFavs, t.id)} />
                  {on ? <span style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: '50%', background: 'var(--sticker)', color: 'var(--on-sticker)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}><Icon name="heart" size={15} /></span> : null}
                </div>
              );
            })}
          </div>
        </React.Fragment>
      ) : null}
      {step === 2 ? (
        <React.Fragment>
          <div><h1 style={h}>Where do you watch?</h1><p style={p}>We'll show what's streaming on your services.</p></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {['Lantern+', 'Orbit', 'Northlight', 'Reel One', 'Parlor', 'Matinee TV', 'Cable or satellite'].map((s) => (
              <Chip key={s} selected={svc.includes(s)} icon={svc.includes(s) ? 'check' : undefined} onClick={() => toggle(svc, setSvc, s)} style={{ height: 44, fontSize: 15 }}>{s}</Chip>
            ))}
          </div>
        </React.Fragment>
      ) : null}
      {step === 3 ? (
        <React.Fragment>
          <div><h1 style={h}>Bring your history?</h1><p style={p}>One tap brings over your ratings, reviews and lists. Totally optional.</p></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {['Letterboxd', 'Serializd', 'Trakt', 'IMDb'].map((s) => (
              <button key={s} type="button" onClick={next} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 56, padding: '0 16px', border: 0, borderRadius: 'var(--radius-md)', background: 'var(--surface-1)', color: 'var(--text)', cursor: 'pointer', font: '600 15px var(--font-ui)', textAlign: 'left' }}>
                <Icon name="download" size={20} color="var(--text-muted)" /><span style={{ flex: 1 }}>Import from {s}</span><Icon name="chevron-right" size={18} color="var(--text-muted)" />
              </button>
            ))}
          </div>
        </React.Fragment>
      ) : null}
      <span style={{ flex: 1 }} />
      <Button full size="lg" onClick={next}>{step === 3 ? 'Start fresh' : step === 1 && favs.length ? 'Next (' + favs.length + ' picked)' : 'Next'}</Button>
    </div>
  );
}
window.Onboarding = Onboarding;
