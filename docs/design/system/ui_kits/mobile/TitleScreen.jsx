function TitleScreen({ item, myRating, myTop5, coach, onBack, onLog, onTop5, onDismissCoach, onReport }) {
  const { Poster, Badge, RatingDisplay, Button, ProviderChip, BestEpisodesList, Top5List, CoachMark, ReviewCard, Tabs, IconButton } = window.Marquee;
  const [tab, setTab] = React.useState('Reviews');
  const tv = item.kind === 'tv';
  return (
    <div>
      <TopBar onBack={onBack} right={<IconButton icon="share" label="Share" />} />
      <div style={{ padding: '4px 16px 32px' }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end' }}>
          <Poster title={item.title} kind={item.kind} meta={item.meta} color={item.color} ink={item.ink} width={132} tilt={-2} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
            <Badge kind={item.kind}>{item.meta}</Badge>
            <h1 style={{ margin: 0, font: '800 28px/1.05 var(--font-display)', letterSpacing: '-0.02em' }}>{item.title}</h1>
            <div style={{ font: '400 13px var(--font-ui)', color: 'var(--text-muted)' }}>{item.sub}</div>
            <RatingDisplay value={item.avg} showValue count={item.count} size={16} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
          <Button icon={myRating ? 'check' : 'plus'} variant={myRating ? 'secondary' : 'primary'} style={{ flex: 1 }} onClick={onLog}>{myRating ? 'You rated it ' + myRating.toFixed(1) : 'Log it'}</Button>
          <Button variant="secondary" icon="bookmark-plus">Watchlist</Button>
        </div>
        <SectionHead>Streaming on</SectionHead>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <ProviderChip name="Lantern+" note="Included" /><ProviderChip name="Orbit" note={tv ? 'Seasons 1 to 2' : 'Rent from $3.99'} />
        </div>
        {tv ? (
          <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <BestEpisodesList show={item.title} total="8,214" episodes={window.MQ.best} />
            {myTop5 && myTop5.length ? (
              <div onClick={onTop5} style={{ cursor: 'pointer' }}><Top5List show={item.title} episodes={myTop5} /></div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Button variant="secondary" full onClick={onTop5}>Pick your Top 5</Button>
                {coach ? <CoachMark title="Pick your Top 5" onDismiss={onDismissCoach} style={{ maxWidth: 'none' }}>You just rated a show. Rank your five favorite episodes and see how fans voted.</CoachMark> : null}
              </div>
            )}
          </div>
        ) : null}
        <Tabs items={tv ? ['Reviews', 'Episodes', 'Cast'] : ['Reviews', 'Cast', 'Details']} value={tab} onChange={setTab} style={{ margin: '28px 0 20px' }} />
        {tab === 'Reviews' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ReviewCard onReport={() => onReport('Dana Okafor')} author="Dana Okafor" date="Watched Mar 2" rating={4.5} likes={128} comments={14} sticker="fan favorite"
              text="The last twenty minutes are so quiet you can hear the whole room deciding whether to forgive him. I did." />
            <ReviewCard onReport={() => onReport('Sam Reyes')} author="Sam Reyes" date="Watched Feb 27" rating={3} likes={9} comments={2} spoiler imported
              text="I did not see the brother coming back. Should have, honestly. The ferry scene is still the best thing in it." />
          </div>
        ) : (
          <div style={{ font: '400 15px/1.5 var(--font-ui)', color: 'var(--text-muted)', padding: '12px 0' }}>Not part of this kit yet.</div>
        )}
      </div>
    </div>
  );
}
window.TitleScreen = TitleScreen;
