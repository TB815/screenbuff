A review in a feed or on a title page: author, rating, serif review text, like/comment/share.

```jsx
<ReviewCard author="Dana Okafor" date="Watched Mar 2" rating={4.5} likes={128} comments={14}
  text="Slow, strange, and worth every minute." sticker="fan favorite" />
<ReviewCard author="Sam Reyes" rating={3} spoiler text="..." imported />
```

Spoiler state is a labelled cover with an icon and text (not blur alone), so it works on native and never relies on colour.
