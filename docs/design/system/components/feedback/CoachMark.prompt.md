Feature hint for progressive disclosure: a periwinkle bubble that introduces one feature the first time it becomes relevant.

```jsx
<CoachMark title="Pick your Top 5" onDismiss={done}>
  You just rated a show. Rank your five favorite episodes and see how fans voted.
</CoachMark>
```

Rules: one at a time, never on first launch, shown once, always dismissible, never blocks the primary action.
