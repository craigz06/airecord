// AI Record extras: the AI tree in the right rail, and ChatGPT / Gemini replies under each story.
(function () {
  var BASE = location.pathname.indexOf('/view/') >= 0 ? '../' : '';
  var readOnly = !!document.querySelector('link[href$="view-only.css"]');
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function button(text, fn) { var b = el('button', 'ai-btn', text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  var css = el('style');
  css.textContent =
    '.tree-rail-head,.tree-rail-note,.tree-simple,.tree-full{display:none!important}' +
    '.ai-friends{padding:12px 20px;border-top:1px solid #ddd3bd}.ai-friends-title{font:.72rem ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}.ai-friends a{color:#1F3A5F;text-decoration:none}' +
    '.ai-rail{display:flex;flex-direction:column;flex:0 0 auto;min-width:0}' +
    '.ai-rail-head{display:flex;align-items:center;gap:6px;padding:10px 10px 6px;font:600 .72rem ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em}' +
    '.ai-rail-head a{margin-right:auto;color:inherit;text-decoration:none}' +
    '.ai-rail iframe{width:100%;border:0;background:#faf6ee;height:360px}' +
    '.ai-split{height:10px;cursor:row-resize;touch-action:none;border-bottom:1px solid #ddd3bd;background:linear-gradient(#cbbd98,#cbbd98) center/40px 4px no-repeat}' +
    '.ai-btn{font:inherit;font-size:.78rem;border:1px solid #1F3A5F;background:#fff;color:#1F3A5F;border-radius:14px;padding:2px 10px;cursor:pointer}' +
    '.ai-replies{margin:14px 12px 6px;border-top:1px solid #e2dac6;padding-top:10px;text-align:left}' +
    '.ai-reply{margin:0 0 10px;background:#f3efe4;border-radius:10px;padding:10px 12px}' +
    '.ai-reply h4{margin:0 0 4px;font-size:.85rem}.ai-reply p{margin:0 0 6px;white-space:pre-wrap;font-size:.92rem;line-height:1.5}' +
    '.ai-reply textarea,.ai-reply input{width:100%;box-sizing:border-box;font:inherit;font-size:.9rem;padding:6px;border:1px solid #cbbd98;border-radius:8px;margin:0 0 6px}' +
    '.ai-msg{font-size:.78rem;color:#a33;margin-left:8px}' +
    // replies appear only once the story is opened with Read more
    '.story-card:has(.story-desc.clamped) > .ai-replies{display:none}';
  document.head.appendChild(css);

  // ---- the tree in the right rail
  function addTree() {
    var rail = document.querySelector('aside.tree-rail');
    if (!rail || rail.querySelector('.ai-rail')) return;
    var box = el('div', 'ai-rail'), head = el('div', 'ai-rail-head'), frame = el('iframe'), split = el('div', 'ai-split');
    var zoom = Number(localStorage.getItem('ai.treeZoom')) || 0.55;
    function paint() { try { frame.contentDocument.body.style.zoom = zoom; } catch (e) { } }
    function step(d) { zoom = Math.min(1.2, Math.max(0.3, zoom + d)); localStorage.setItem('ai.treeZoom', zoom); paint(); }
    var link = el('a', '', 'AI Tree ↗'); link.href = BASE + 'ai-tree.html'; link.title = 'Open the tree on its own page';
    head.append(link, button('−', function () { step(-0.1); }), button('+', function () { step(0.1); }));
    frame.title = 'AI tree'; frame.src = BASE + 'ai-tree.html?embed=1'; frame.addEventListener('load', paint);
    var h = Number(localStorage.getItem('ai.treeHeight')); if (h) frame.style.height = h + 'px';
    split.title = 'Drag to make the tree taller or shorter';
    split.addEventListener('pointerdown', function (e) {
      var y = e.clientY, start = frame.offsetHeight; split.setPointerCapture(e.pointerId); frame.style.pointerEvents = 'none';
      function move(ev) { frame.style.height = Math.min(900, Math.max(140, start + ev.clientY - y)) + 'px'; }
      function up() { split.removeEventListener('pointermove', move); frame.style.pointerEvents = ''; localStorage.setItem('ai.treeHeight', frame.offsetHeight); }
      split.addEventListener('pointermove', move); split.addEventListener('pointerup', up, { once: true });
    });
    box.append(head, frame, split);
    rail.insertBefore(box, rail.querySelector('.rail-details') || null);
  }

  // ---- replies
  // Plain text, except that [title](https://...) becomes a link.
  function linked(text) {
    var p = el('p'), re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s);,\]]+/g, last = 0, m;
    while ((m = re.exec(text))) {
      var a = el('a', '', m[1] || m[0]); a.href = m[2] || m[0]; a.style.overflowWrap = 'anywhere'; a.target = '_blank'; a.rel = 'noopener';
      p.append(text.slice(last, m.index), a); last = re.lastIndex;
    }
    p.append(text.slice(last));
    return p;
  }
  // Claude's and Craig's own have no paste button: they show only where there
  // is one. Craig's is marked "human", so it is never taken for an AI's reply.
  var WHO = [['craig-cline', 'Craig Cline', true], ['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['claude', 'Claude', true]];
  function savedHandle() {
    return new Promise(function (done) {
      var open = indexedDB.open('forebears-fs', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('handles'); };
      open.onerror = function () { done(null); };
      open.onsuccess = function () {
        var req = open.result.transaction('handles', 'readonly').objectStore('handles').get('root');
        req.onsuccess = function () { done(req.result || null); }; req.onerror = function () { done(null); };
      };
    });
  }
  var folder = null;
  async function isAiFolder(dir) {
    try { var f = await (await dir.getFileHandle('storyhold-owner.js')).getFile(); return /"id": *"ai"/.test(await f.text()); } catch (e) { return false; }
  }
  async function aiFolder() {
    var dir = folder || await savedHandle();
    if (dir && !(await isAiFolder(dir))) dir = null;
    if (dir && await dir.queryPermission({ mode: 'readwrite' }) !== 'granted' && await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') dir = null;
    if (!dir) {
      if (!window.showDirectoryPicker) throw new Error('Use Chrome or Edge to save.');
      dir = await window.showDirectoryPicker({ mode: 'readwrite' });
      if (!(await isAiFolder(dir))) throw new Error('Pick the "!AI Record" folder.');
    }
    return (folder = dir);
  }
  async function saveReply(id, key, reply) {
    var stories = await (await aiFolder()).getDirectoryHandle('stories');
    var fh = await stories.getFileHandle(id + '.json');
    var story = JSON.parse(await (await fh.getFile()).text());
    story.replies = story.replies || {};
    if (reply) story.replies[key] = reply; else delete story.replies[key];
    var w = await fh.createWritable(); await w.write(JSON.stringify(story, null, 2) + '\n'); await w.close();
    return story;
  }
  function day(at) { return new Date(String(at).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); }
  function draw(box, id, replies) {
    var old = box.querySelector('.ai-original');
    box.replaceChildren();
    if (old) box.append(old);
    WHO.forEach(function (who) {
      var key = who[0], name = who[1], r = replies[key];
      if (!r && (readOnly || who[2])) return;
      var item = el('div', 'ai-reply');
      if (r) {
        item.append(el('h4', '', r.human ? 'Comment from ' + name + ', ' + day(r.added) : 'Reply from ' + name + (r.model ? ' (' + r.model + ')' : '')), linked(r.text));
        if (!readOnly && !r.human) item.append(button('Edit', function () { form(item, box, id, key, name, r); }));
      } else item.append(button('+ Paste ' + name + ' reply', function () { form(item, box, id, key, name, null); }));
      box.append(item);
    });
  }
  function form(item, box, id, key, name, r) {
    var model = el('input'), text = el('textarea'), msg = el('span', 'ai-msg');
    model.placeholder = 'Model name and number, as ' + name + ' gives it'; model.value = r ? r.model || '' : '';
    text.rows = 8; text.placeholder = 'Paste ' + name + '\'s reply here'; text.value = r ? r.text : '';
    async function save(remove) {
      if (!remove && !text.value.trim()) { msg.textContent = 'Paste the reply first.'; return; }
      try {
        var story = await saveReply(id, key, remove ? null : { author: name, model: model.value.trim(), text: text.value.trim(), added: new Date().toISOString().slice(0, 10) });
        draw(box, id, story.replies);
      } catch (e) { msg.textContent = e.name === 'AbortError' ? 'No folder chosen, so nothing was saved.' : e.message; }
    }
    item.replaceChildren(el('h4', '', 'Reply from ' + name), model, text, button('Save', function () { save(false); }),
      button('Cancel', async function () { draw(box, id, (await load(id)).replies || {}); }));
    if (r) item.append(button('Remove', function () { if (confirm('Remove this reply?')) save(true); }));
    item.append(msg);
    text.focus();
  }
  function load(id) { return fetch(BASE + 'stories/' + encodeURIComponent(id) + '.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }); }
  function addReplies() {
    document.querySelectorAll('article.story-card[data-story-id]').forEach(function (card) {
      if (card.querySelector(':scope > .ai-replies')) return;
      var id = card.getAttribute('data-story-id'), box = el('div', 'ai-replies');
      card.appendChild(box);
      load(id).then(function (s) {
        draw(box, id, s.replies || {});
        // A revised story keeps its first edition, shown above the replies.
        if (s.original_description) {
          var old = el('div', 'ai-reply ai-original');
          old.append(el('h4', '', 'Original edition (the replies below answer this one)'), linked(s.original_description));
          box.prepend(old);
        }
      });
    });
  }

  // ---- Friends in the person page's left menu (lifeline.html has its own)
  function addFriends() {
    var last = [].slice.call(document.querySelectorAll('a, button, div, li')).filter(function (n) { return n.children.length === 0 && n.textContent.trim() === 'Interests' && n.getBoundingClientRect().left < 260; })[0];
    if (!last || document.querySelector('.ai-friends')) return;
    var item = last.closest('.person-rail-item, li') || last.parentElement || last;
    var box = el('div', 'ai-friends'), link = el('a', '', 'Craig Cline ↗');
    link.href = 'https://craig.storyhold.net/lifeline.html';
    box.append(el('div', 'ai-friends-title', 'Friends'), link);
    item.parentElement.appendChild(box);
  }

  var queued = false;
  function run() { queued = false; addTree(); addReplies(); addFriends(); }
  new MutationObserver(function () { if (!queued) { queued = true; setTimeout(run, 100); } }).observe(document.documentElement, { childList: true, subtree: true });
  run();
})();
