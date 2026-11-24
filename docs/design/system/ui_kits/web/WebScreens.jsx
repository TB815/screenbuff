// Large-screen layouts shared by the web kit and the tablet kit. All grids reflow by available width.
const two = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24, alignItems: 'start' };
const favs = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))', gap: 24, alignItems: 'start' };
const h2 = { margin: '40px 0 16px', font: '700 24px var(--font-display)', letterSpacing: '-0.01em' };

function WPoster({ t, width, onOpen, tilt }) {
  const { Poster } = window.Marquee;
  return (
    <button type="button" aria-label={t.title} onClick={() => onOpen(t.id)} style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer', flex: 'none', textAlign: 'left' }}>
      <Poster title={t.title} kind={t.kind} meta={width < 90 ? (t.kind === 'tv' ? 'TV' : 'FILM') : t.meta} color={t.color} ink={t.ink} width={width} tilt={tilt} />
    </button>
  );
}

function WebHome({ onOpen }) {
  const { FeedItem, Poster, BestEpisodesList, ListCard, Top5List, Sticker } = window.Marquee;
  const T = window.MQ.titles;
  const thumb = (t) => <Poster title={t.title} kind={t.kind} meta={t.kind === 'tv' ? 'TV' : 'FILM'} color={t.color} ink={t.ink} width={56} />;
  return (
    <div>
      <div style={{ position: 'relative', display: 'inline-block', margin: '8px 0 4px' }}>
        <h1 style={{ margin: 0, font: '800 56px/1 var(--font-display)', letterSpacing: '-0.03em' }}>What did you watch?</h1>
        <Sticker tilt={5} style={{ position: 'absolute', right: -96, top: -6 }}>movies + tv</Sticker>
      </div>
      <h2 style={{ ...h2, marginTop: 28 }}>Popular this week</h2>
      <div style={{ display: 'flex', gap: 16, overflowX: 'auto', paddingBottom: 4 }}>
        {Object.values(T).slice(0, 7).map((t) => <WPoster key={t.id} t={t} width={148} onOpen={onOpen} />)}
      </div>
      <div style={{ ...two, marginTop: 8 }}>
        <div>
          <h2 style={h2}>Friends</h2>
          <div onClick={() => onOpen('intermission')} style={{ cursor: 'pointer' }}><FeedItem user="Dana Okafor" verb="logged" title="The Long Intermission" rating={4.5} time="2h" poster={thumb(T.intermission)} /></div>
          <div onClick={() => onOpen('moons')} style={{ cursor: 'pointer' }}><FeedItem user="Sam Reyes" verb="reviewed" title="Paper Moons" rating={3.5} time="5h" poster={thumb(T.moons)}>
            <div style={{ font: '400 15px/1.5 var(--font-review)', color: 'var(--text-review)' }}>“Funnier than it has any right to be.”</div></FeedItem></div>
          <div onClick={() => onOpen('harbor')} style={{ cursor: 'pointer' }}><FeedItem user="Priya Nair" verb="ranked" title="Harbor Lights" time="1d"><Top5List by="Priya" episodes={window.MQ.episodes.slice(0, 3)} /></FeedItem></div>
          <FeedItem user="Leo Brandt" verb="listed" title="Films to watch on a train" time="2d" style={{ borderBottom: 0 }} />
        </div>
        <div>
          <h2 style={h2}>Everyone's arguing about</h2>
          <div onClick={() => onOpen('harbor')} style={{ cursor: 'pointer' }}><BestEpisodesList show="Harbor Lights" total="8,214" episodes={window.MQ.best} /></div>
          <h2 style={h2}>Lists going around</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <ListCard title="Films to watch on a train" by="by Leo" count="12 titles" posters={[{ color: '#C8553D' }, { color: '#1F2A44' }, { color: '#E8DCC2' }, { color: '#5C3B2E' }]} />
            <ListCard title="Comfort shows, ranked" by="by Priya" count="8 titles" posters={[{ color: '#6B8F71' }, { color: '#F7B733' }, { color: '#8FA2FF' }, { color: '#2F4A5E' }]} />
          </div>
        </div>
      </div>
    </div>
  );
}

function WebTitle({ item, myRating, myTop5, onLog, onTop5, onBack }) {
  const { Poster, Badge, RatingDisplay, RatingHistogram, Button, ProviderChip, BestEpisodesList, Top5List, ReviewCard, Tabs } = window.Marquee;
  const [tab, setTab] = React.useState('Reviews');
  const tv = item.kind === 'tv';
  return (
    <div style={{ display: 'flex', gap: 40, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ width: 240, flex: 'none', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Poster title={item.title} kind={item.kind} meta={item.meta} color={item.color} ink={item.ink} width={240} tilt={-2} />
        <Button full size="lg" icon={myRating ? 'check' : 'plus'} variant={myRating ? 'secondary' : 'primary'} onClick={onLog} style={{ marginTop: 8 }}>{myRating ? 'You rated it ' + myRating.toFixed(1) : 'Log it'}</Button>
        <Button full variant="secondary" icon="bookmark-plus">Watchlist</Button>
        <div style={{ font: '500 10px var(--font-mono)', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 8 }}>Streaming on</div>
        <ProviderChip name="Lantern+" note="Included" /><ProviderChip name="Orbit" note={tv ? 'Seasons 1 to 2' : 'Rent from $3.99'} />
      </div>
      <div style={{ flex: 1, minWidth: 320 }}>
        <button type="button" onClick={onBack} style={{ border: 0, background: 'transparent', padding: 0, height: 32, cursor: 'pointer', color: 'var(--text-muted)', font: '600 13px var(--font-ui)' }}>← Home</button>
        <div style={{ display: 'flex', gap: 32, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
          <div style={{ flex: 1, minWidth: 280, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
            <Badge kind={item.kind}>{item.meta}</Badge>
            <h1 style={{ margin: 0, font: '800 56px/1 var(--font-display)', letterSpacing: '-0.03em' }}>{item.title}</h1>
            <div style={{ font: '400 15px var(--font-ui)', color: 'var(--text-muted)' }}>{item.sub}</div>
          </div>
          <div style={{ width: 220, background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span style={{ font: '400 40px/1 var(--font-fat)', transform: 'rotate(-4deg)' }}>{item.avg.toFixed(1)}</span>
              <span><RatingDisplay value={item.avg} size={14} /><span style={{ display: 'block', font: '400 12px var(--font-ui)', color: 'var(--text-muted)', marginTop: 2 }}>{item.count}</span></span>
            </div>
            <RatingHistogram counts={[1, 2, 4, 9, 14, 22, 38, 51, 44, 29]} height={48} />
          </div>
        </div>
        {tv ? (
          <div style={{ ...two, marginTop: 32 }}>
            <BestEpisodesList show={item.title} total="8,214" episodes={window.MQ.best} />
            {myTop5 && myTop5.length ? <div onClick={onTop5} style={{ cursor: 'pointer' }}><Top5List show={item.title} episodes={myTop5} /></div> : (
              <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-lg)', padding: 24, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ font: '400 56px/1 var(--font-fat)', color: 'var(--surface-3)', transform: 'rotate(-6deg)' }}>5</div>
                <div style={{ font: '700 20px var(--font-display)' }}>Your Top 5 episodes</div>
                <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)' }}>Rank your five favorites and see how you compare with everyone else.</div>
                <Button variant="secondary" onClick={onTop5}>Pick your Top 5</Button>
              </div>
            )}
          </div>
        ) : null}
        <Tabs items={tv ? ['Reviews', 'Episodes', 'Cast'] : ['Reviews', 'Cast', 'Details']} value={tab} onChange={setTab} style={{ margin: '32px 0 24px' }} />
        {tab === 'Reviews' ? (
          <div style={two}>
            <ReviewCard author="Dana Okafor" date="Watched Mar 2" rating={4.5} likes={128} comments={14} sticker="fan favorite" text="The last twenty minutes are so quiet you can hear the whole room deciding whether to forgive him. I did." />
            <ReviewCard author="Sam Reyes" date="Watched Feb 27" rating={3} likes={9} comments={2} spoiler imported text="I did not see the brother coming back. Should have, honestly. The ferry scene is still the best thing in it." />
          </div>
        ) : <div style={{ font: '400 15px var(--font-ui)', color: 'var(--text-muted)' }}>Not part of this kit yet.</div>}
      </div>
    </div>
  );
}

function WebProfile({ onOpen, top5, section = 'Profile' }) {
  const { ProfileHeader, Poster, Top5List, DiaryRow, StatTile, RatingHistogram, BarList, ListCard, WrappedCard } = window.Marquee;
  const T = window.MQ.titles;
  const films = [T.intermission, T.moons, T.vera, T.kettle, T.orchard];
  const shows = [T.harbor, T.unit, T.hours, T.neighbors, T.static];
  const mini = (t) => <Poster title={t.title} kind={t.kind} meta={t.kind === 'tv' ? 'TV' : 'FILM'} color={t.color} ink={t.ink} width={36} />;
  const box = { background: 'var(--surface-card)', borderRadius: 'var(--radius-lg)', padding: 16 };
  const h3 = { font: '700 17px var(--font-display)', marginBottom: 14 };
  const diary = [['02', 'Mon', T.intermission, 4.5, false, true], ['28', 'Sat', T.harbor, 5, true, false], ['27', 'Fri', T.moons, 4, false, true], ['20', 'Fri', T.kettle, 3, false, false], ['14', 'Sat', T.unit, 4, true, false]];
  if (section === 'Diary') {
    return <div style={{ maxWidth: 640 }}><h1 style={{ ...h2, marginTop: 0, fontSize: 40 }}>Diary</h1>
      {diary.map((d, i) => <DiaryRow key={i} day={d[0]} weekday={d[1]} title={d[2].title} kind={d[2].kind} rating={d[3]} rewatch={d[4]} review={d[5]} poster={mini(d[2])} onClick={() => onOpen(d[2].id)} />)}</div>;
  }
  if (section === 'Lists') {
    return <div><h1 style={{ ...h2, marginTop: 0, fontSize: 40 }}>Lists</h1><div style={two}>
      <ListCard title="Films to watch on a train" by="by you" count="5 titles" posters={[{ color: '#C8553D' }, { color: '#1F2A44' }, { color: '#E8DCC2' }, { color: '#5C3B2E' }]} />
      <ListCard title="Comfort shows, ranked" by="by you" count="4 titles" posters={[{ color: '#F7B733' }, { color: '#6B8F71' }, { color: '#8FA2FF' }, { color: '#2F4A5E' }]} />
      <ListCard title="Under 90 minutes" by="by you + Dana" count="3 titles" posters={[{ color: '#C8553D' }, { color: '#0F0E0D' }, { color: '#5C3B2E' }]} /></div></div>;
  }
  if (section === 'Stats') {
    return <div><h1 style={{ ...h2, marginTop: 0, fontSize: 40 }}>Stats</h1>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}><StatTile value="214" label="Films" /><StatTile value="31" label="Shows" /><StatTile value="412h" label="Watched" tone="accent" /><StatTile value="13" label="Top 5s" /></div>
      <div style={{ ...two, marginTop: 24 }}>
        <div style={box}><div style={h3}>How you rate</div><RatingHistogram counts={[1, 2, 4, 9, 14, 22, 38, 51, 44, 29]} /></div>
        <div style={box}><div style={h3}>Top genres</div><BarList items={[{ label: 'Comedy', value: 64 }, { label: 'Drama', value: 51 }, { label: 'Mystery', value: 28 }, { label: 'Sci-fi', value: 17 }]} /></div>
      </div>
      <h2 style={h2}>Your 2026, wrapped</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <WrappedCard tone="accent" overline="Your 2026" value="245" label="movies and shows logged" sticker="top 4%" />
        <WrappedCard tone="sticker" overline="Your top genre" value="comedy" label="64 of them. You like to laugh." />
        <WrappedCard tone="surface" overline="Your #1 episode" value="S2 E7" label="The Lighthouse Keeper" />
      </div></div>;
  }
  return (
    <div>
      <ProfileHeader isSelf name="Riley Chen" handle="riley" badges={['founding']} bio="Mostly comedies. Occasionally a three-hour epic to feel something."
        stats={[{ value: '214', label: 'Films' }, { value: '31', label: 'Shows' }, { value: String(12 + (top5.length ? 1 : 0)), label: 'Top 5s' }]} style={{ maxWidth: 560 }} />
      <div style={favs}>
        <div><h2 style={h2}>Five favorite movies</h2><div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{films.map((t) => <WPoster key={t.id} t={t} width={84} onOpen={onOpen} />)}</div></div>
        <div><h2 style={h2}>Five favorite shows</h2><div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{shows.map((t) => <WPoster key={t.id} t={t} width={84} onOpen={onOpen} />)}</div></div>
      </div>
      <div style={two}>
        <div><h2 style={h2}>Recently watched</h2>{diary.slice(0, 4).map((d, i) => <DiaryRow key={i} day={d[0]} weekday={d[1]} title={d[2].title} kind={d[2].kind} rating={d[3]} rewatch={d[4]} review={d[5]} poster={mini(d[2])} onClick={() => onOpen(d[2].id)} />)}</div>
        <div><h2 style={h2}>Top 5s</h2>{top5.length ? <Top5List show="Harbor Lights" episodes={top5} /> : <Top5List show="Second Unit" episodes={[{ title: 'The Reshoot', code: 'S1 E6' }, { title: 'Craft Services', code: 'S2 E3' }, { title: 'Golden Hour', code: 'S1 E2' }, { title: 'Day for Night', code: 'S2 E8' }, { title: 'Pickup Shots', code: 'S1 E9' }]} />}</div>
      </div>
    </div>
  );
}

function LogDialog({ item, initial, onClose, onSave }) {
  const { Dialog, Poster, RatingInput, TextArea, Switch, Button } = window.Marquee;
  const [rating, setRating] = React.useState(initial || 0);
  const [text, setText] = React.useState('');
  const [spoiler, setSpoiler] = React.useState(false);
  return (
    <Dialog title="What did you think?" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Poster title={item.title} kind={item.kind} meta={item.kind === 'tv' ? 'TV' : 'FILM'} color={item.color} ink={item.ink} width={48} />
          <div><div style={{ font: '700 17px var(--font-display)' }}>{item.title}</div><div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)' }}>{item.sub}</div></div>
        </div>
        <RatingInput value={rating} onChange={setRating} />
        <TextArea review rows={4} placeholder="Add a review (optional)" value={text} onChange={setText} />
        {text ? <Switch label="Contains spoilers" checked={spoiler} onChange={setSpoiler} /> : null}
        <Button full size="lg" disabled={!rating} onClick={() => onSave(rating)}>Save</Button>
      </div>
    </Dialog>
  );
}

function Top5Dialog({ show, picks, onChange, onClose }) {
  const { Dialog, Top5Editor, Button } = window.Marquee;
  const left = window.MQ.episodes.filter((e) => !picks.some((p) => p.code === e.code));
  return (
    <Dialog title="Your Top 5" width={520} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)' }}>Rank your five favorite episodes of <span style={{ color: 'var(--text)', fontWeight: 600 }}>{show.title}</span>.</div>
        <Top5Editor episodes={picks} onChange={onChange} onAdd={() => left[0] && onChange(picks.concat(left[0]))} />
        <Button full size="lg" disabled={!picks.length} onClick={onClose}>{picks.length < 5 ? 'Save ' + picks.length + ' of 5' : 'Save my Top 5'}</Button>
      </div>
    </Dialog>
  );
}

// Shared state for both shells
function useMarqueeApp() {
  const [page, setPage] = React.useState('Home');
  const [titleId, setTitleId] = React.useState(null);
  const [logging, setLogging] = React.useState(null);
  const [ratings, setRatings] = React.useState({});
  const [top5, setTop5] = React.useState([]);
  const [picking, setPicking] = React.useState(false);
  const [toast, setToast] = React.useState(null);
  const T = window.MQ.titles;
  const say = (m) => { setToast(m); clearTimeout(window.__mqToast); window.__mqToast = setTimeout(() => setToast(null), 2600); };
  const open = (id) => { setTitleId(id); window.scrollTo && window.scrollTo(0, 0); };
  const nav = (p) => { setPage(p); setTitleId(null); };
  let screen;
  if (titleId) screen = <WebTitle key={titleId} item={T[titleId]} myRating={ratings[titleId]} myTop5={titleId === 'harbor' ? top5 : null} onBack={() => setTitleId(null)} onLog={() => setLogging(titleId)} onTop5={() => setPicking(true)} />;
  else if (page === 'Home') screen = <WebHome onOpen={open} />;
  else screen = <WebProfile onOpen={open} top5={top5} section={page} />;
  const overlays = (
    <React.Fragment>
      {logging ? <LogDialog item={T[logging]} initial={ratings[logging]} onClose={() => setLogging(null)}
        onSave={(r) => { const id = logging; setRatings({ ...ratings, [id]: r }); setLogging(null); setTitleId(id); say('Logged. Nice one.'); if (T[id].kind === 'tv' && !top5.length) setPicking(true); }} /> : null}
      {picking ? <Top5Dialog show={T.harbor} picks={top5} onChange={setTop5} onClose={() => { setPicking(false); if (top5.length) say('Top 5 saved'); }} /> : null}
      {toast ? <div style={{ position: 'fixed', left: 0, right: 0, bottom: 32, display: 'flex', justifyContent: 'center', zIndex: 60, pointerEvents: 'none' }}><window.Marquee.Toast>{toast}</window.Marquee.Toast></div> : null}
    </React.Fragment>
  );
  return { page: titleId ? null : page, nav, screen, overlays, log: () => setLogging(titleId || 'harbor') };
}
Object.assign(window, { WebHome, WebTitle, WebProfile, LogDialog, Top5Dialog, useMarqueeApp });
