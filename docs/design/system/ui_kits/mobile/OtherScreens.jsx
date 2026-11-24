function SearchScreen({ onOpen }) {
  const { Input, SegmentedControl, Chip } = window.Marquee;
  const [q, setQ] = React.useState('');
  const [kind, setKind] = React.useState('All');
  const [mine, setMine] = React.useState(false);
  const all = Object.values(window.MQ.titles).filter((t) => (kind === 'All' || (kind === 'TV') === (t.kind === 'tv')) && t.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div style={{ padding: '8px 16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Input icon="search" placeholder="Find a movie or show" value={q} onChange={setQ} />
      <SegmentedControl options={['All', 'Movies', 'TV']} value={kind} onChange={setKind} />
      <div style={{ display: 'flex', gap: 8 }}><Chip selected={mine} icon={mine ? 'check' : undefined} onClick={() => setMine(!mine)}>On my services</Chip><Chip>Under 90 min</Chip></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, justifyItems: 'center' }}>
        {all.map((t) => <PosterButton key={t.id} item={t} width={110} onOpen={onOpen} />)}
      </div>
    </div>
  );
}

function WatchlistScreen({ onFind }) {
  const { EmptyState, Button } = window.Marquee;
  return (
    <div>
      <TopBar title="Watchlist" />
      <EmptyState glyph="0" title="Nothing saved yet" action={<Button icon="search" onClick={onFind}>Find something</Button>}>
        Save what you want to watch and we'll tell you where it's streaming.
      </EmptyState>
    </div>
  );
}

function ProfileScreen({ onOpen, onList, onWrapped, top5, ratings, section, onSection }) {
  const { ProfileHeader, Top5List, ReviewCard, Tabs } = window.Marquee;
  const T = window.MQ.titles;
  const films = [T.intermission, T.moons, T.vera, T.kettle, T.orchard];
  const shows = [T.harbor, T.unit, T.hours, T.neighbors, T.static];
  const ids = Object.keys(ratings);
  const nFilm = ids.filter((id) => T[id].kind === 'film').length;
  const nTv = ids.length - nFilm;
  return (
    <div style={{ padding: '12px 16px 24px' }}>
      <ProfileHeader isSelf name="Riley Chen" handle="riley" badges={['founding']} bio="Mostly comedies. Occasionally a three-hour epic to feel something."
        stats={[{ value: String(214 + nFilm), label: 'Films' }, { value: String(31 + nTv), label: 'Shows' }, { value: String(12 + (top5.length ? 1 : 0)), label: 'Top 5s' }]} />
      <Tabs items={['Profile', 'Diary', 'Lists', 'Stats']} value={section} onChange={onSection} style={{ marginTop: 20 }} />
      {section === 'Diary' ? <DiaryTab onOpen={onOpen} ratings={ratings} /> : null}
      {section === 'Lists' ? <ListsTab onList={onList} /> : null}
      {section === 'Stats' ? <StatsTab onWrapped={onWrapped} /> : null}
      {section === 'Profile' ? (
        <div>
          <SectionHead>Five favorite movies</SectionHead>
          <div style={{ display: 'flex', gap: 12 }}>{films.map((t) => <PosterButton key={t.id} item={t} width={62} onOpen={onOpen} />)}</div>
          <SectionHead>Five favorite shows</SectionHead>
          <div style={{ display: 'flex', gap: 12 }}>{shows.map((t) => <PosterButton key={t.id} item={t} width={62} onOpen={onOpen} />)}</div>
          {top5.length ? <div style={{ marginTop: 24 }}><Top5List show="Harbor Lights" episodes={top5} /></div> : null}
          <SectionHead>Recent reviews</SectionHead>
          <ReviewCard author="Riley Chen" date="Watched Feb 20" title="Paper Moons" rating={4} likes={22} comments={3} text="Ninety minutes, four good jokes a minute. More of this, please." />
        </div>
      ) : null}
    </div>
  );
}
Object.assign(window, { SearchScreen, WatchlistScreen, ProfileScreen });
