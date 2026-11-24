Bottom sheet over a scrim; the container for the log composer, report flow, and menus. Fills its nearest positioned ancestor.

```jsx
<Sheet open={open} title="What did you think?" onClose={close}>
  <RatingInput value={r} onChange={setR} />
  <Button full>Save</Button>
</Sheet>
```

On desktop web present the same content as a centred modal (max-width 480px, radius-xl on all corners).
