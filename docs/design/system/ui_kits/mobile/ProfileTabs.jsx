// Diary, Lists, List detail and Stats: reached from the tabs on Profile.
const MQ_LISTS = [
  { id: 'train', title: 'Films to watch on a train', by: 'by you', ids: ['moons', 'vera', 'intermission', 'orchard', 'kettle'], note: 'Nothing over two hours. Window seat required.' },
  { id: 'comfort', title: 'Comfort shows, ranked', by: 'by you', ids: ['neighbors', 'unit', 'hours', 'harbor'], note: 'For when the day has been a lot.' },
  { id: 'short', title: 'Under 90 minutes', by: 'by you + Dana', ids: ['moons', 'kettle', 'orchard'], note: 'A shared list. Add yours.' },
];

function DiaryTab({ onOpen, ratings }) {
  const { DiaryRow, Poster } = window.Marquee;
  const T = window.MQ.titles;
  const mini = (t) => <Poster title={t.title} kind={t.kind} meta={t.kind === 'tv' ? 'TV' : 'FILM'} color={t.color} ink={t.ink} width={36} />;
  const today = Object.keys(ratings).map((id) => ({ d: '10', w: 'Tue', t: T[id], r: ratings[id] }));
  const march = today.concat([{ d: '02', w: 'Mon', t: T.intermission, r: 4.5, review: true }]);
  const feb = [{ d: '28', w: 'Sat', t: T.harbor, r: 5, rewatch: true }, { d: '27', w: 'Fri', t: T.moons, r: 4, review: true }, { d: '20', w: 'Fri', t: T.kettle, r: 3 }, { d: '14', w: 'Sat', t: T.unit, r: 4, rewatch: true }];
  const month = { font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', padding: '20px 0 6px' };
  const rows = (list) => list.map((e, i) => <DiaryRow key={i} day={e.d} weekday={e.w} title={e.t.title} kind={e.t.kind} rating={e.r} rewatch={e.rewatch} review={e.review} poster={mini(e.t)} onClick={() => onOpen(e.t.id)} />);
  return <div><div style={month}>March 2026</div>{rows(march)}<div style={month}>February 2026</div>{rows(feb)}</div>;
}

function ListsTab({ onList }) {
  const { ListCard, Button } = window.Marquee;
  const T = window.MQ.titles;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 20 }}>
      {MQ_LISTS.map((l) => <ListCard key={l.id} title={l.title} by={l.by} count={l.ids.length + ' titles'} posters={l.ids.map((id) => ({ color: T[id].color }))} onClick={() => onList(l.id)} />)}
      <Button variant="secondary" icon="plus" full>New list</Button>
    </div>
  );
}

function ListScreen({ id, onBack, onOpen }) {
  const { IconButton } = window.Marquee;
  const l = MQ_LISTS.find((x) => x.id === id);
  const T = window.MQ.titles;
  return (
    <div>
      <TopBar onBack={onBack} right={<IconButton icon="share" label="Share" />} />
      <div style={{ padding: '0 16px 32px' }}>
        <h1 style={{ margin: 0, font: '800 28px/1.05 var(--font-display)', letterSpacing: '-0.02em' }}>{l.title}</h1>
        <div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)', marginTop: 6 }}>{l.by} · {l.ids.length} titles · ranked</div>
        <p style={{ margin: '12px 0 20px', font: '400 17px/1.6 var(--font-review)', color: 'var(--text-review)' }}>{l.note}</p>
        {l.ids.map((tid, i) => (
          <div key={tid} onClick={() => onOpen(tid)} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
            <div style={{ font: '400 36px/1 var(--font-fat)', width: 30, textAlign: 'center', color: i ? 'var(--accent)' : 'var(--sticker)', transform: 'rotate(' + [-6, 4, -3, 5, -4][i % 5] + 'deg)' }}>{i + 1}</div>
            <PosterButton item={T[tid]} width={48} onOpen={onOpen} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ font: '600 15px/1.3 var(--font-ui)' }}>{T[tid].title}</div>
              <div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)' }}>{T[tid].sub}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StatsTab({ onWrapped }) {
  const { StatTile, RatingHistogram, BarList, Button } = window.Marquee;
  const box = { background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16 };
  const h = { font: '700 17px var(--font-display)', marginBottom: 14 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 20 }}>
      <button type="button" onClick={onWrapped} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, padding: '18px 16px', border: 0, borderRadius: 'var(--radius-lg)', background: 'var(--accent)', color: 'var(--on-accent)', cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ font: '400 44px/1 var(--font-fat)', transform: 'rotate(-5deg)' }}>2026</span>
        <span style={{ flex: 1 }}><span style={{ display: 'block', font: '700 17px var(--font-display)' }}>Your year, wrapped</span><span style={{ display: 'block', font: '400 13px var(--font-ui)', marginTop: 2 }}>Five slides. Takes a minute.</span></span>
        <span style={{ font: '700 13px var(--font-ui)', background: 'var(--on-accent)', color: 'var(--accent)', padding: '9px 14px', borderRadius: 'var(--radius-md)' }}>Play</span>
      </button>
      <div style={{ display: 'flex', gap: 12 }}><StatTile value="214" label="Films" /><StatTile value="31" label="Shows" /><StatTile value="412h" label="Watched" /></div>
      <div style={box}><div style={h}>How you rate</div><RatingHistogram counts={[1, 2, 4, 9, 14, 22, 38, 51, 44, 29]} /></div>
      <div style={box}><div style={h}>Top genres</div><BarList items={[{ label: 'Comedy', value: 64 }, { label: 'Drama', value: 51 }, { label: 'Mystery', value: 28 }, { label: 'Sci-fi', value: 17 }]} /></div>
      <div style={box}><div style={h}>Movies vs TV</div><BarList items={[{ label: 'Movies', value: 286 }, { label: 'TV', value: 126 }]} /><div style={{ font: '400 12px var(--font-ui)', color: 'var(--text-muted)', marginTop: 10 }}>Hours watched this year</div></div>
    </div>
  );
}
Object.assign(window, { DiaryTab, ListsTab, ListScreen, StatsTab });
