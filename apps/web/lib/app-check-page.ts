// The page the phone app shows in a WebView to run the bot check at sign-in (Turnstile can't run
// inside an app). It is written out by hand, not a React page, so that it holds only the widget: no
// navigation, session, analytics or error reporting.
//
// What it tells the app, each as a JSON string through window.ReactNativeWebView.postMessage:
//   {"type":"token","token":"..."}          passed. Works once, for five minutes.
//   {"type":"interactive"}                  the person has something to do on the page
//   {"type":"expired"}                      drop the last token: it wasn't used in time. Not a
//                                           failure: a new check has started, and its answer follows
//   {"type":"failed","reason":"unavailable"}  no token: not passed, couldn't run, or no answer
//   {"type":"failed","reason":"off"}          no site key: the check isn't in use
// "Try again" on the page starts a new check, so a token can follow a failure.
// The token goes nowhere else: not to a parent or opener, the address, storage or the console.
import { themes } from "@screenbuff/ui/tokens";
import { jsonLdText } from "./seo";
import { CHECK_FAILED_COPY, CHECK_WAIT_MS, TURNSTILE_SCRIPT } from "./turnstile";

const { bg, text, accent, onAccent } = themes.dark;

const style = `
html{color-scheme:dark}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:${bg};color:${text};font:16px/1.5 system-ui,sans-serif;text-align:center}
p{margin:0;padding:0 16px}
button{min-height:44px;padding:0 18px;border:0;border-radius:12px;background:${accent};color:${onAccent};font:inherit;font-weight:600}
[hidden]{display:none}`;

// Runs in the page, before Cloudflare's script. `settings` is filled in below.
const script = `
var app = window.ReactNativeWebView;
function tell(message) { if (app) app.postMessage(JSON.stringify(message)); }
if (!settings) tell({ type: "failed", reason: "off" });
else {
  var box = document.getElementById("check");
  var words = document.getElementById("words");
  var again = document.getElementById("again");
  var widget, timer, over;
  function show(message, canRetry) { words.textContent = message; again.hidden = !canRetry; }
  function fail(reason) {
    if (over) return;
    over = true;
    clearTimeout(timer);
    show(settings.failed, true);
    tell({ type: "failed", reason: reason });
  }
  function giveTime() {
    clearTimeout(timer);
    timer = setTimeout(function () { fail("unavailable"); }, settings.wait);
  }
  function begin() {
    over = false;
    show("Checking you're human\\u2026", false);
    giveTime();
  }
  function draw() {
    if (!window.turnstile) return fail("unavailable");
    try {
      widget = window.turnstile.render(box, {
        sitekey: settings.key,
        theme: "dark",
        size: window.innerWidth < 300 ? "compact" : "normal",
        retry: "never",
        "refresh-expired": "never",
        "response-field": false,
        callback: function (token) {
          over = true;
          clearTimeout(timer);
          show("", false);
          tell({ type: "token", token: token });
        },
        "error-callback": function () { fail("unavailable"); return true; },
        "expired-callback": function () {
          tell({ type: "expired" });
          begin();
          window.turnstile.reset(widget);
        },
        "before-interactive-callback": function () {
          clearTimeout(timer);
          show("", false);
          tell({ type: "interactive" });
        },
        "after-interactive-callback": giveTime,
        "unsupported-callback": function () { fail("unavailable"); return true; }
      });
    } catch (error) { fail("unavailable"); }
  }
  function load() {
    var tag = document.createElement("script");
    tag.src = settings.script;
    tag.onload = draw;
    tag.onerror = function () { tag.remove(); fail("unavailable"); };
    document.head.append(tag);
  }
  again.onclick = function () {
    begin();
    if (widget !== undefined) window.turnstile.reset(widget);
    else if (window.turnstile) draw();
    else load();
  };
  begin();
  load();
}`;

export function appCheckPage(siteKey: string | undefined, nonce: string): string {
  const settings = siteKey
    ? { key: siteKey, script: TURNSTILE_SCRIPT, wait: CHECK_WAIT_MS, failed: CHECK_FAILED_COPY }
    : null;
  const body = siteKey
    ? `<div id="check"></div>
<p id="words" role="status"></p>
<button id="again" type="button" hidden>Try again</button>`
    : `<p>This check isn't in use right now.</p>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Checking you're human</title>
<style>${style}</style>
</head>
<body>
${body}
<script nonce="${nonce}">
(function () {
var settings = ${settings ? jsonLdText(settings) : "null"};
${script}
})();
</script>
</body>
</html>`;
}
