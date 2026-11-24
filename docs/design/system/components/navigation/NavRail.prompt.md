Tablet side rail: monogram, raised Log button, then icon + label destinations. Replaces the phone tab bar from 600px wide.

```jsx
<NavRail active="home" onNav={go} onLog={openLog} items={[{ id: 'home', icon: 'house', label: 'Home' }, { id: 'profile', icon: 'user', label: 'Profile' }]} />
```
