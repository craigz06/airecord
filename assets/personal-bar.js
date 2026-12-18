// Gold "Personal Site" strip across the top of every page of Craig's own
// Storyhold (on his Mac and on storyhold.net), so it's always clear which
// site he is working on. lifeline.html draws its own strip above the feed.
// Never shown in a blank, customer or web-app Storyhold
// (window.__STORYHOLD_BLANK__ is set on every page there).
(function () {
  if (window.__STORYHOLD_BLANK__) return;
  // Also turns on the Navy and gold scheme for the shared top bar (assets/toolbar.js).
  document.documentElement.classList.add('sh-personal');
  function add() {
    if (document.querySelector('.personal-banner, .personal-bar')) return;
    var b = document.createElement('div');
    b.className = 'personal-bar';
    b.textContent = 'Personal Site';
    b.setAttribute('style', 'display:block;margin:0;padding:6px 14px;background:#D4AF37;color:#000;text-align:center;'
      + "font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:700;font-size:12px;letter-spacing:0.2em;"
      + 'text-transform:uppercase;line-height:1.4;position:relative;z-index:1000');
    document.body.insertBefore(b, document.body.firstChild);
    // On this Mac, say which folder the page is served from: start.command
    // writes storyhold-folder.json each time it starts the server (never
    // published, never in Git). The published site keeps "Personal Site".
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && window.fetch) {
      fetch('/storyhold-folder.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.folder) return;
          var s = document.createElement('span');
          s.setAttribute('style', 'font-weight:400;letter-spacing:0.05em;text-transform:none');
          s.textContent = ' · On this Mac: ' + j.folder;
          b.appendChild(s);
        })
        .catch(function () { /* no file: an older start, or not started by start.command */ });
    }
  }
  if (document.body) add();
  else document.addEventListener('DOMContentLoaded', add, { once: true });
  // The help chat (assets/help-chat.js) on this Mac too; it asks the live
  // help chat on storyhold.net. Not on craig.storyhold.net.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !document.querySelector('script[data-help-chat]')) {
    var hc = document.createElement('script');
    hc.src = '/assets/help-chat.js';
    hc.setAttribute('data-help-chat', '');
    document.head.appendChild(hc);
  }
})();
