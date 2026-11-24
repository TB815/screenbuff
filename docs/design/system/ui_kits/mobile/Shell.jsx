// Phone chrome shared by every screen: status bar, top bar, tab bar, poster button.
function PosterButton({ item, width, onOpen, tilt }) {
  const { Poster } = window.Marquee;
  return (
    <button type="button" onClick={() => onOpen(item.id)} aria-label={item.title}
      style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer', flex: 'none', textAlign: 'left' }}>
      <Poster title={item.title} kind={item.kind} meta={width < 80 ? (item.kind === 'tv' ? 'TV' : 'FILM') : item.meta} color={item.color} ink={item.ink} width={width} tilt={tilt} />
    </button>
  );
}

function StatusBar() {
  return (
    <div style={{ height: 50, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', padding: '0 28px 8px', font: '600 15px var(--font-ui)', color: 'var(--text)' }}>
      <span>9:41</span><span style={{ font: '500 11px var(--font-mono)', color: 'var(--text-muted)' }}>5G</span>
    </div>
  );
}

function TopBar({ title, onBack, right }) {
  const { Icon } = window.Marquee;
  return (
    <div style={{ display: 'flex', alignItems: 'center', minHeight: 48, padding: '0 16px 0 6px', flex: 'none' }}>
      {onBack ? (
        <button type="button" aria-label="Back" onClick={onBack} style={{ width: 44, height: 44, border: 0, background: 'transparent', color: 'var(--text)', cursor: 'pointer' }}><Icon name="chevron-left" size={24} /></button>
      ) : <span style={{ width: 10 }} />}
      <div style={{ flex: 1, font: '700 20px var(--font-display)', letterSpacing: '-0.01em' }}>{title}</div>
      {right || null}
    </div>
  );
}

function TabBar({ tab, onTab, onLog }) {
  const { Icon } = window.Marquee;
  const items = [['home', 'house', 'Home'], ['search', 'search', 'Search'], ['log', 'plus', 'Log'], ['watchlist', 'bookmark', 'Watchlist'], ['profile', 'user', 'Profile']];
  return (
    <nav style={{ display: 'flex', alignItems: 'flex-start', flex: 'none', height: 84, padding: '8px 8px 0', boxSizing: 'border-box', background: 'var(--surface-1)', borderTop: '1px solid var(--border)' }}>
      {items.map(([id, icon, label]) => id === 'log' ? (
        <button key={id} type="button" aria-label="Log something" onClick={onLog}
          style={{ flex: 1, display: 'flex', justifyContent: 'center', border: 0, background: 'transparent', cursor: 'pointer', padding: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: '50%', background: 'var(--accent)', color: 'var(--on-accent)' }}><Icon name="plus" size={26} /></span>
        </button>
      ) : (
        <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}
          style={{ flex: 1, minHeight: 48, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, paddingTop: 6, border: 0, background: 'transparent', cursor: 'pointer',
            color: tab === id ? 'var(--accent)' : 'var(--text-muted)', font: '600 11px var(--font-ui)' }}>
          <Icon name={icon} size={22} />{label}
        </button>
      ))}
    </nav>
  );
}

function SectionHead({ children, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '24px 0 12px' }}>
      <h2 style={{ margin: 0, font: '700 20px var(--font-display)', letterSpacing: '-0.01em' }}>{children}</h2>
      {action ? <span style={{ font: '600 13px var(--font-ui)', color: 'var(--accent)' }}>{action}</span> : null}
    </div>
  );
}

Object.assign(window, { PosterButton, StatusBar, TopBar, TabBar, SectionHead });
