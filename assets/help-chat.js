// Help chat box for storyhold.net (Dec 13, 2026): a "Help" button that opens
// a small panel. Questions go to the help-chat Netlify Function
// (netlify/functions/help-chat), which answers from help/help-guide.md.
// Added to the <head> of the public site's pages by package-netlify.js only.
//
// Privacy: it sends only what the person types and the last few turns of
// this chat. It never reads the Storyhold folder, the page or the account.
// The conversation lives only in this page and is gone when it closes.
(function () {
  if (window.__storyholdHelpChat) return;
  window.__storyholdHelpChat = true;

  // On storyhold.net (and `netlify dev`) the function is on the same site;
  // elsewhere (Craig's Storyhold on his Mac) ask the live one.
  var ENDPOINT = /^(www\.)?storyhold\.net$/.test(location.hostname) || location.port === '8888'
    ? '/api/help-chat' : 'https://storyhold.net/api/help-chat';
  var HISTORY_TURNS = 6;
  var history = [];   // [{ role: 'user' | 'assistant', text }]
  var busy = false;

  // A speech bubble with a small asterisk in it, drawn here (a plain
  // eight-ray star, not Anthropic's own logo).
  var ICON = '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">'
    + '<path d="M7 3h18a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H13l-6 5v-5a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z" fill="#D97757"/>'
    + '<g stroke="#fff" stroke-width="2.2" stroke-linecap="round">'
    + '<path d="M16 8v11"/><path d="M10.5 13.5h11"/><path d="M12.1 9.6l7.8 7.8"/><path d="M19.9 9.6l-7.8 7.8"/>'
    + '</g></svg>';

  var css = ''
    // Bottom right, above Netlify's "Powered by Netlify" badge (64px tall in
    // that corner, a little higher on some phones), and clear of the top bar.
    + '.shc-btn{position:fixed;right:18px;bottom:96px;z-index:100001;display:flex;align-items:center;gap:8px;background:#14532D;color:#fff;border:0;border-radius:28px;padding:6px 16px 6px 8px;font-family:"Fraunces",Georgia,serif;font-size:1rem;cursor:pointer;box-shadow:0 2px 4px rgba(31,35,40,.08),0 10px 28px -10px rgba(31,35,40,.5);transition:transform .15s ease,box-shadow .15s ease}'
    + '.shc-btn:hover{background:#0F3F22;transform:translateY(1px);box-shadow:0 2px 4px rgba(31,35,40,.08),0 14px 32px -10px rgba(31,35,40,.55)}'
    + '.shc-btn svg{flex:none;display:block;background:#fff;border-radius:50%;padding:3px;width:30px;height:30px;box-sizing:border-box}'
    + '.shc-panel{position:fixed;right:18px;bottom:154px;z-index:100002;width:min(370px,calc(100vw - 40px));height:min(540px,calc(100vh - 170px));display:flex;flex-direction:column;overflow:hidden;background:#FBF6EF;color:#1F2328;border:1px solid #DCE0D9;border-radius:16px;box-shadow:0 12px 40px -12px rgba(31,35,40,.5);font-family:inherit;font-size:0.92rem;opacity:0;transform:translateY(-12px) scale(.98);transform-origin:top right;visibility:hidden;transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s}'
    + '.shc-panel.open{opacity:1;transform:none;visibility:visible;transition:opacity .18s ease,transform .18s ease}'
    + '.shc-head{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#14532D;color:#fff}'
    + '.shc-head svg{flex:none;background:#fff;border-radius:50%;padding:4px;width:36px;height:36px;box-sizing:border-box}'
    + '.shc-head{cursor:move;touch-action:none;user-select:none}'
    + '.shc-btn{touch-action:none}'
    + '.shc-btn.shc-dragging,.shc-head.shc-dragging{cursor:grabbing}'
    + '.shc-title{flex:1;line-height:1.2}'
    + '.shc-title b{display:block;font-family:"Fraunces",Georgia,serif;font-weight:600;font-size:1.05rem}'
    + '.shc-title span{font-size:0.78rem;opacity:.8}'
    + '.shc-close{background:none;border:0;font-size:1.5rem;line-height:1;cursor:pointer;color:#fff;opacity:.8;padding:0 4px}'
    + '.shc-close:hover{opacity:1}'
    + '.shc-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px}'
    + '.shc-msg{white-space:pre-wrap;line-height:1.4;padding:8px 11px;border-radius:14px;max-width:88%}'
    + '.shc-msg.user{align-self:flex-end;background:#14532D;color:#fff;border-bottom-right-radius:4px}'
    + '.shc-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #DCE0D9;border-bottom-left-radius:4px}'
    + '.shc-msg.wait{color:#57606A;font-style:italic}'
    + '.shc-form{display:flex;gap:6px;padding:10px 12px 4px;border-top:1px solid #DCE0D9;background:#fff}'
    + '.shc-form textarea{flex:1;resize:none;font:inherit;padding:7px 10px;border:1px solid #DCE0D9;border-radius:18px;background:#fff;color:#1F2328}'
    + '.shc-form button{background:#D97757;color:#fff;border:0;border-radius:18px;padding:0 16px;font:inherit;cursor:pointer}'
    + '.shc-form button:hover{background:#C4643F}'
    + '.shc-form button:disabled{opacity:.5;cursor:default}'
    + '.shc-note{padding:4px 14px 10px;font-size:0.72rem;color:#57606A;background:#fff}'
    + '@media (prefers-reduced-motion:reduce){.shc-btn,.shc-panel{transition:none}}'
    + '@media print{.shc-btn,.shc-panel{display:none!important}}';

  // Answers may use **bold** and `code` marks: show bold as bold and drop the
  // backticks, building text nodes only (never HTML from the answer).
  function fill(node, text) {
    node.textContent = '';
    String(text).replace(/`/g, '').split(/\*\*(.+?)\*\*/g).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) { var b = document.createElement('b'); b.textContent = part; node.appendChild(b); }
      else node.appendChild(document.createTextNode(part));
    });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function build() {
    var style = el('style');
    style.textContent = css;
    document.head.appendChild(style);

    var btn = el('button', 'shc-btn');
    btn.type = 'button';
    btn.innerHTML = ICON;   // fixed markup above, nothing from outside
    btn.appendChild(el('span', null, 'Ask for help'));
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'shc-panel');
    btn.title = 'Click to open help. Drag to move.';

    var panel = el('div', 'shc-panel');
    panel.id = 'shc-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Storyhold help');

    var head = el('div', 'shc-head');
    head.innerHTML = ICON;
    var title = el('div', 'shc-title');
    title.appendChild(el('b', null, 'Storyhold help'));
    title.appendChild(el('span', null, 'Drag this bar to move me'));
    head.appendChild(title);
    var close = el('button', 'shc-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close help');
    head.appendChild(close);

    var log = el('div', 'shc-log');
    log.setAttribute('aria-live', 'polite');
    log.appendChild(el('div', 'shc-msg assistant', 'Hi! Ask me anything about using Storyhold, such as how to add a story or connect your folder.'));

    var form = el('form', 'shc-form');
    var input = el('textarea');
    input.rows = 2;
    input.maxLength = 1000;
    input.placeholder = 'Type your question';
    input.setAttribute('aria-label', 'Your question');
    var send = el('button', null, 'Ask');
    send.type = 'submit';
    form.appendChild(input);
    form.appendChild(send);

    var note = el('div', 'shc-note', 'Questions go to an AI service to be answered. Don\'t type private family details.');

    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(form);
    panel.appendChild(note);
    document.body.appendChild(panel);
    document.body.appendChild(btn);

    // Both the pill and the chat window can be dragged out of the way of a
    // menu or anything else underneath. Positions last only while the page
    // is open (nothing is stored).
    var panelMoved = false;
    function clampTo(elm, left, top) {
      var w = elm.offsetWidth, h = elm.offsetHeight;
      left = Math.max(4, Math.min(left, window.innerWidth - w - 4));
      top = Math.max(4, Math.min(top, window.innerHeight - h - 4));
      elm.style.left = left + 'px';
      elm.style.top = top + 'px';
      elm.style.right = 'auto';
      elm.style.bottom = 'auto';
    }
    function draggable(handle, target, onDragged) {
      var start = null;
      // Follow the pointer anywhere on the page once it is pressed on the
      // handle, so a quick drag can't slip off the pill.
      function move(e) {
        if (!start || e.pointerId !== start.id) return;
        var dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!start.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        if (!start.moved) { start.moved = true; handle.classList.add('shc-dragging'); }
        e.preventDefault();
        clampTo(target, start.left + dx, start.top + dy);
      }
      function end(e) {
        if (!start || e.pointerId !== start.id) return;
        var moved = start.moved;
        start = null;
        document.removeEventListener('pointermove', move, true);
        document.removeEventListener('pointerup', end, true);
        document.removeEventListener('pointercancel', end, true);
        handle.classList.remove('shc-dragging');
        if (moved) {
          onDragged && onDragged();
          // A drag of the pill is not a click on it, nor on what is under it.
          var stop = function (ev) { ev.stopImmediatePropagation(); ev.preventDefault(); };
          document.addEventListener('click', stop, { capture: true, once: true });
          setTimeout(function () { document.removeEventListener('click', stop, { capture: true }); }, 0);
        }
      }
      handle.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || e.target.closest('.shc-close')) return;
        var r = target.getBoundingClientRect();
        start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false, id: e.pointerId };
        document.addEventListener('pointermove', move, true);
        document.addEventListener('pointerup', end, true);
        document.addEventListener('pointercancel', end, true);
      });
    }
    draggable(head, panel, function () { panelMoved = true; });
    draggable(btn, btn, function () { if (panel.classList.contains('open') && !panelMoved) placeByPill(); });
    // Until the window itself is moved, it opens next to the pill: below it,
    // or above it when the pill is low on the screen.
    function placeByPill() {
      var b = btn.getBoundingClientRect();
      var top = b.bottom + 10;
      if (top + panel.offsetHeight > window.innerHeight - 4) top = b.top - 10 - panel.offsetHeight;
      clampTo(panel, b.right - panel.offsetWidth, top);
    }
    window.addEventListener('resize', function () {
      if (btn.style.left) clampTo(btn, parseFloat(btn.style.left), parseFloat(btn.style.top));
      if (panel.style.left) clampTo(panel, parseFloat(panel.style.left), parseFloat(panel.style.top));
    });

    function setOpen(open) {
      if (open && !panelMoved) placeByPill();
      panel.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) input.focus(); else btn.focus();
    }
    btn.addEventListener('click', function () { setOpen(!panel.classList.contains('open')); });
    close.addEventListener('click', function () { setOpen(false); });
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); }
    });

    function add(role, text, extra) {
      var m = el('div', 'shc-msg ' + role + (extra ? ' ' + extra : ''), text);
      log.appendChild(m);
      log.scrollTop = log.scrollHeight;
      return m;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var question = input.value.trim();
      if (!question || busy) return;
      busy = true;
      send.disabled = true;
      input.value = '';
      add('user', question);
      var waiting = add('assistant', 'Thinking…', 'wait');
      // Only these two things leave the page: the question and recent turns.
      var payload = { question: question, history: history.slice(-HISTORY_TURNS) };
      fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (data) {
          var answer = (data && data.answer) || 'Sorry, the help assistant couldn\'t answer just now. Please try again later.';
          fill(waiting, answer);
          waiting.classList.remove('wait');
          history.push({ role: 'user', text: question }, { role: 'assistant', text: answer });
          history = history.slice(-HISTORY_TURNS);
        })
        .catch(function () {
          waiting.textContent = 'Sorry, the help assistant couldn\'t be reached. Please check your connection and try again.';
          waiting.classList.remove('wait');
        })
        .then(function () { busy = false; send.disabled = false; input.focus(); });
    });
  }

  // Loaded in <head>. Wait for <body>; a page stopped early (app-boot.js on
  // a browser Storyhold can't use) may never fire DOMContentLoaded.
  (function start() {
    if (document.body) build();
    else setTimeout(start, 50);
  })();
})();
