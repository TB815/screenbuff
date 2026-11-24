function HomeScreen({ onOpen }) {
  const { FeedItem, Poster, Sticker, Top5List } = window.Marquee;
  const T = window.MQ.titles;
  const row = [T.intermission, T.harbor, T.moons, T.vera, T.hours];
  const thumb = (t) => <Poster title={t.title} kind={t.kind} meta={t.kind === 'tv' ? 'TV' : 'FILM'} color={t.color} ink={t.ink} width={56} />;
  return (
    <div style={{ padding: '0 16px 24px' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', height: 56 }}>
        <div style={{ font: '400 34px/1 var(--font-fat)', color: 'var(--accent)', transform: 'rotate(-3deg)', transformOrigin: 'left center' }}>marquee</div>
      </div>
      <SectionHead action="See all">Popular this week</SectionHead>
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 4px' }}>
        {row.map((t) => <PosterButton key={t.id} item={t} width={112} onOpen={onOpen} />)}
      </div>
      <SectionHead>Friends</SectionHead>
      <div onClick={() => onOpen('intermission')} style={{ cursor: 'pointer' }}>
        <FeedItem user="Dana Okafor" verb="logged" title="The Long Intermission" rating={4.5} time="2h" poster={thumb(T.intermission)} />
      </div>
      <div onClick={() => onOpen('moons')} style={{ cursor: 'pointer' }}>
        <FeedItem user="Sam Reyes" verb="reviewed" title="Paper Moons" rating={3.5} time="5h" poster={thumb(T.moons)}>
          <div style={{ font: '400 15px/1.5 var(--font-review)', color: 'var(--text-review)' }}>“Funnier than it has any right to be.”</div>
        </FeedItem>
      </div>
      <div onClick={() => onOpen('harbor')} style={{ cursor: 'pointer' }}>
        <FeedItem user="Priya Nair" verb="ranked" title="Harbor Lights" time="1d" style={{ borderBottom: 0 }}>
          <Top5List by="Priya" episodes={window.MQ.episodes.slice(0, 3)} style={{ background: 'var(--surface-1)' }} />
        </FeedItem>
      </div>
    </div>
  );
}
window.HomeScreen = HomeScreen;
