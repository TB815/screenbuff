One row of friends' activity. Five variants by `verb`: logged, reviewed, ranked (Top 5), listed, liked.

```jsx
<FeedItem user="Dana Okafor" verb="logged" title="The Long Intermission" rating={4.5} time="2h"
  poster={<Poster title="The Long Intermission" width={56} />} />
<FeedItem user="Sam Reyes" verb="ranked" title="Harbor Lights" time="1d">
  <Top5List by="Sam" episodes={eps} />
</FeedItem>
```
