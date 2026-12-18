// "Copy reply instructions" on each AI Record article. The text is in reply-instructions.js.
(function () {
  var LABEL = 'Copy reply instructions';

  // Older way of copying, for when navigator.clipboard is missing or refused.
  function copyWithTextarea(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }

  function copy(text) {
    var first = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    return first.then(function () { return true; }, function () { return copyWithTextarea(text); });
  }

  // Both ways failed: show the text, selected, to copy by hand.
  function showBox(wrap, text) {
    var box = wrap.querySelector('textarea');
    if (!box) {
      box = document.createElement('textarea');
      box.readOnly = true;
      box.rows = 12;
      box.setAttribute('aria-label', 'Reply instructions: copy this text');
      box.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin-top:8px;font:inherit;font-size:0.85rem';
      wrap.appendChild(box);
    }
    box.value = text;
    box.focus();
    box.select();
  }

  function make() {
    var wrap = document.createElement('div');
    wrap.className = 'ai-copy';
    wrap.style.cssText = 'margin:8px 0 4px';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn small ghost';
    button.textContent = LABEL;
    var timer = 0;
    button.addEventListener('click', function (e) {
      e.stopPropagation();
      var text = window.AI_REPLY_INSTRUCTIONS || '';
      copy(text).then(function (ok) {
        if (!ok) { showBox(wrap, text); return; }
        var box = wrap.querySelector('textarea');
        if (box) box.remove();
        button.textContent = 'Copied';
        clearTimeout(timer);
        timer = setTimeout(function () { button.textContent = LABEL; }, 2000);
      });
    });
    wrap.appendChild(button);
    return wrap;
  }

  function add() {
    document.querySelectorAll('article.story-card[data-story-id]').forEach(function (card) {
      if (card.querySelector(':scope > .ai-copy')) return;
      var text = card.querySelector(':scope > .story-desc');
      if (text) card.insertBefore(make(), text);
    });
  }

  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; add(); }, 100);
  }).observe(document.documentElement, { childList: true, subtree: true });
  add();
})();
