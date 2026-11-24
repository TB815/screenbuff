Edit version of the Top 5: five numbered slots, reorder with up/down, optional note per pick, dashed empty slots.

```jsx
<Top5Editor episodes={picks} onChange={setPicks} onAdd={() => openEpisodePicker()} />
```

On native, add drag-to-reorder on the row; the up/down buttons stay as the accessible alternative.
