Centred modal for tablet and desktop; the large-screen counterpart of Sheet with the same content.

```jsx
<Dialog open={open} title="What did you think?" onClose={close}>
  <RatingInput value={r} onChange={setR} />
</Dialog>
```

Use Sheet below 600px wide and Dialog above.
