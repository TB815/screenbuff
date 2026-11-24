// Preview helper for card + UI-kit pages: resolves the component namespace.
// Uses the generated _ds_bundle.js when present; otherwise compiles the .jsx sources in the browser (needs React + Babel loaded).
(function () {
  var FILES = ['core/Icon','core/Button','core/IconButton','core/Chip','core/Sticker','core/Tabs','core/SegmentedControl','core/Switch','core/Input','core/TextArea','core/Avatar','core/Badge','core/RadioRow',
    'media/Poster','media/RatingDisplay','media/RatingInput','media/ReviewCard','media/ProviderChip',
    'top5/Top5List','top5/Top5Editor','top5/BestEpisodesList',
    'feedback/Sheet','feedback/Toast','feedback/CoachMark','feedback/EmptyState','feedback/Skeleton','feedback/Dialog',
    'social/FollowButton','social/FeedItem','social/ProfileHeader',
    'lists/ListCard','lists/DiaryRow','stats/StatTile','stats/RatingHistogram','stats/BarList','stats/WrappedCard','navigation/TopNav','navigation/NavRail'];
  function find() {
    var keys = Object.keys(window);
    for (var i = 0; i < keys.length; i++) {
      try { var v = window[keys[i]]; if (v && typeof v === 'object' && v.Sticker && v.Top5List) return v; } catch (e) {}
    }
    return null;
  }
  window.loadMarquee = async function (root) {
    try {
      var head = await fetch(root + '_ds_bundle.js', { method: 'HEAD' });
      if (head.ok) {
        await new Promise(function (res) { var s = document.createElement('script'); s.src = root + '_ds_bundle.js'; s.onload = res; s.onerror = res; document.head.appendChild(s); });
        var ns = find(); if (ns) return ns;
      }
    } catch (e) {}
    var NS = {};
    var srcs = await Promise.all(FILES.map(function (f) { return fetch(root + 'components/' + f + '.jsx').then(function (r) { return r.text(); }); }));
    for (var i = 0; i < FILES.length; i++) {
      var name = FILES[i].split('/').pop();
      var src = srcs[i];
      src = src.replace(/^import .*$/gm, '').replace(/export function /g, 'function ');
      var code = Babel.transform(src, { presets: ['react'] }).code;
      var fn = new Function('React', 'NS', 'with (NS) {' + code + '; return ' + name + '; }');
      NS[name] = fn(React, NS);
    }
    return NS;
  };
})();
