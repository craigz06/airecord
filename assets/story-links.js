// Links to one story on storyhold.net, shared by lifeline.html (the
// ?story=<id> deep link and the "Share link" button) and package-netlify.js
// (the /s/<id>.html Facebook preview pages).
//
//   https://craig.storyhold.net/?story=<id>      the feed, opened at that story
//   https://craig.storyhold.net/s/<id>.html      a static page with Open Graph
//                                          tags, which sends the visitor on
//                                          to /?story=<id>, query string kept
//
// Story ids never change in the data except through ALIASES below: when a
// story gets a new id, add "old id": "new id" here so links already posted
// keep working. Both ids open the story, and /s/<old id>.html is built too.
// The links work whichever of the two ids the story's file has today, so a
// file can be renamed before or after its entry goes in here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StoryholdStoryLinks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Craig's stories live at craig.storyhold.net since the Dec 2026 swap
  // (storyhold.net is the public web app; its old /s/ and /?story= links
  // forward here). Keep in step with sites.json's personal.origin.
  var SITE = 'https://craig.storyhold.net';

  // old id -> new id
  var ALIASES = {
    'whjy-ai-agents-need-a-governor-gwp3': 'why-ai-agents-need-a-governor-gwp3'
  };

  // The id a link means today: follows ALIASES (also chains of renames).
  function resolveId(id) {
    var seen = {};
    id = String(id || '');
    while (Object.prototype.hasOwnProperty.call(ALIASES, id) && !seen[id]) {
      seen[id] = true;
      id = ALIASES[id];
    }
    return id;
  }

  // Every old id that leads to this one.
  function aliasesOf(id) {
    return Object.keys(ALIASES).filter(function (old) { return old !== id && resolveId(old) === id; });
  }

  // True when two ids name the same story (the same id, or linked through
  // ALIASES in either direction).
  function sameStory(a, b) {
    return !!a && !!b && resolveId(a) === resolveId(b);
  }

  // The story a link means, out of a list of stories: the exact id first,
  // else the story whose id (old or new) resolves to the same one.
  function findStory(list, id) {
    if (!id || !list) return null;
    var i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    for (i = 0; i < list.length; i++) if (list[i] && sameStory(list[i].id, id)) return list[i];
    return null;
  }

  function slug(text) {
    return String(text || '').toLowerCase()
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // Words that don't tell one story from another.
  var SMALL = ('a an and are as at be but by can do does for from had has have how i if in into is it its ' +
    'me my need needs no not of on or our so than that the their them then there these they this to ' +
    'too us was we were what when where which who why will with you your').split(' ');

  // Default utm_campaign: the first and last telling words of the title,
  // e.g. "Why AI Agents Need A Governor" -> "ai-governor".
  function campaignSlug(title) {
    var words = slug(title).split('-').filter(function (w) { return w && SMALL.indexOf(w) < 0; });
    if (!words.length) return slug(title).slice(0, 30).replace(/-+$/, '') || 'story';
    var pick = words.length === 1 ? words : [words[0], words[words.length - 1]];
    return pick.join('-').slice(0, 30).replace(/-+$/, '');
  }

  function sharePagePath(id) { return '/s/' + encodeURIComponent(id) + '.html'; }

  // What the Share link button copies.
  function shareUrl(id, campaign, source) {
    return SITE + sharePagePath(resolveId(id)) +
      '?utm_source=' + encodeURIComponent(source || 'facebook') +
      '&utm_campaign=' + encodeURIComponent(slug(campaign) || 'story');
  }

  // Where /s/<id>.html sends the visitor: /?story=<id>, followed by the
  // query string the share page was opened with (utm_ tags, fbclid),
  // unchanged. Any story= already in it is dropped, so the page's own id wins.
  function feedHref(id, search) {
    var rest = String(search || '').replace(/^\?/, '').split('&')
      .filter(function (p) { return p && !/^story=/.test(p); }).join('&');
    return '/?story=' + encodeURIComponent(id) + (rest ? '&' + rest : '');
  }

  // Puts text on the clipboard. Resolves true when it got there, false when
  // the browser refused (then show the text so it can be copied by hand).
  // navigator.clipboard first (it must be called straight from the click,
  // which iPhone Safari and Chrome insist on), else the older copy command.
  function copyText(text) {
    return new Promise(function (resolve) {
      function legacy() {
        var ok = false;
        try {
          var t = document.createElement('textarea');
          t.value = text;
          t.setAttribute('readonly', '');
          // 16px stops iPhone Safari zooming in on the hidden box.
          t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
          document.body.appendChild(t);
          t.focus(); t.select(); t.setSelectionRange(0, text.length);
          ok = document.execCommand('copy');
          t.remove();
        } catch (e) { ok = false; }
        resolve(!!ok);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, legacy);
      } else legacy();
    });
  }

  // ---- The Share panel (Craig's own copy on this Mac only) ----
  // Dec 16, 2026: sharing a story to Facebook as one routine. The page turns
  // it on by setting StoryholdStoryLinks.local = { describe: id -> story text }
  // (lifeline.html, never on the published sites). Then the Share link
  // button and the round "f" open this panel instead of copying straight away.
  var PANEL_CAMPAIGN = 'storyhold-product';

  // Story text without its Markdown, on one line.
  function plainText(md) {
    return String(md || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      .replace(/[*_`~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  // The first sentence of the story, for a one-line intro (about 200
  // characters at most, cut at a word).
  function firstSentence(md) {
    var text = plainText(md);
    var m = /^(.{20,}?[.!?])(\s|$)/.exec(text);
    var line = m ? m[1] : text;
    if (line.length > 200) line = line.slice(0, 201).replace(/\s+\S*$/, '') + '…';
    return line;
  }
  // The share page without utm_ tags, as Facebook's Sharing Debugger wants it.
  function cleanShareUrl(id) { return SITE + sharePagePath(resolveId(id)); }
  function debuggerUrl(id) { return 'https://developers.facebook.com/tools/debug/?q=' + encodeURIComponent(cleanShareUrl(id)); }

  // Is the story's share page on the live site yet? The local server
  // (tools/local-server.js) asks on the page's behalf, since the browser
  // can't read another site's answer. 'yes', 'no' or 'unknown'.
  var publishedCache = {};
  function isPublished(id) {
    id = resolveId(id);
    if (publishedCache[id]) return publishedCache[id];
    publishedCache[id] = fetch('/storyhold-share-status?id=' + encodeURIComponent(id), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && d.status === 200 ? 'yes' : (d && d.status === 404 ? 'no' : 'unknown'); })
      .catch(function () { return 'unknown'; });
    publishedCache[id].then(function (v) { if (v === 'unknown') delete publishedCache[id]; });
    return publishedCache[id];
  }

  var panelComponent = {
    props: { storyId: String, title: String },
    emits: ['close'],
    data: function () { return { campaign: PANEL_CAMPAIGN, intro: '', copied: '', manual: '', published: 'checking', pos: { top: '0px', left: '0px' } }; },
    computed: {
      link: function () { return shareUrl(this.storyId, this.campaign || PANEL_CAMPAIGN); },
      checkUrl: function () { return debuggerUrl(this.storyId); }
    },
    created: function () {
      var local = (typeof window !== 'undefined' && window.StoryholdStoryLinks && window.StoryholdStoryLinks.local) || {};
      var text = '';
      try { text = local.describe ? local.describe(this.storyId) : ''; } catch (e) { text = ''; }
      this.intro = firstSentence(text) || (this.title || '');
      var self = this;
      isPublished(this.storyId).then(function (v) { self.published = v; });
    },
    // The panel floats over the page (it is moved to <body>), so the hero
    // picture's frame can't cut it off; it sits just under the button that
    // opened it, and follows it when the page scrolls.
    mounted: function () {
      var self = this;
      this.onKey = function (e) { if (e.key === 'Escape') self.$emit('close'); };
      this.onMove = function () { self.place(); };
      // A click anywhere else closes it (after this click has finished).
      this.onOutside = function (e) {
        var el = document.querySelector('.share-panel');
        var opener = self.$parent && self.$parent.$el;
        if (el && el.contains(e.target)) return;
        if (opener && opener.contains && opener.contains(e.target)) return;
        self.$emit('close');
      };
      setTimeout(function () { document.addEventListener('click', self.onOutside, true); }, 0);
      document.addEventListener('keydown', this.onKey);
      window.addEventListener('scroll', this.onMove, true);
      window.addEventListener('resize', this.onMove);
      this.place();
    },
    beforeUnmount: function () {
      document.removeEventListener('click', this.onOutside, true);
      document.removeEventListener('keydown', this.onKey);
      window.removeEventListener('scroll', this.onMove, true);
      window.removeEventListener('resize', this.onMove);
    },
    methods: {
      place: function () {
        var anchor = this.$parent && this.$parent.$el;
        var btn = anchor && anchor.querySelector ? (anchor.querySelector('button') || anchor) : null;
        if (!btn || !btn.getBoundingClientRect) return;
        var r = btn.getBoundingClientRect(), w = Math.min(320, window.innerWidth * 0.86);
        var left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
        if (r.left + w < window.innerWidth - 8 && r.right - w < 8) left = Math.max(8, r.left);
        this.pos = { top: Math.round(r.bottom + 4) + 'px', left: Math.round(left) + 'px' };
      },
      copy: function (what) {
        var text = what === 'link' ? this.link : this.intro;
        var self = this;
        self.manual = '';
        copyText(text).then(function (ok) {
          if (ok) {
            self.copied = what;
            clearTimeout(self.timer);
            self.timer = setTimeout(function () { self.copied = ''; }, 2200);
          } else self.manual = text;
        });
      }
    },
    template:
      '<teleport to="body"><span class="share-panel" :style="pos" role="dialog" aria-label="Share this story on Facebook" @click.stop @pointerdown.stop @mousedown.stop @touchstart.stop @dblclick.stop>' +
      '<span class="share-panel-head"><b>Share on Facebook</b>' +
      '<button type="button" class="story-edit-btn share-panel-close" aria-label="Close" @click="$emit(\'close\')">×</button></span>' +
      '<span class="share-panel-warn" v-if="published === \'no\'">This story isn’t on craig.storyhold.net yet. Publish first, or the link will lead nowhere.</span>' +
      '<label class="share-panel-row">Campaign <input v-model="campaign" spellcheck="false" @keydown.enter.prevent="copy(\'link\')"></label>' +
      '<button type="button" class="share-panel-btn" @click="copy(\'link\')">{{ copied === \'link\' ? \'Link copied ✓\' : \'Copy Facebook link\' }}</button>' +
      '<label class="share-panel-row share-panel-intro">Intro line <textarea v-model="intro" rows="3"></textarea></label>' +
      '<button type="button" class="share-panel-btn" @click="copy(\'intro\')">{{ copied === \'intro\' ? \'Intro copied ✓\' : \'Copy intro line\' }}</button>' +
      '<a class="share-panel-btn share-panel-check" :href="checkUrl" target="_blank" rel="noopener">Check preview</a>' +
      '<input class="share-panel-manual" v-if="manual" readonly :value="manual" aria-label="Copy this by hand" @focus="$event.target.select()">' +
      '<small class="share-panel-note">If you changed the title or image after sharing before, use Check preview and click Scrape Again.</small>' +
      '</span></teleport>'
  };
  function panelOn() {
    return typeof window !== 'undefined' && !!(window.StoryholdStoryLinks && window.StoryholdStoryLinks.local);
  }

  // The "Share link" button by a story's date. Click it, change the
  // campaign word if you like, then Copy. (On Craig's own copy: "Share",
  // which opens the Share panel.)
  var component = {
    components: { 'share-panel': panelComponent },
    props: { storyId: String, title: String },
    data: function () { return { open: false, campaign: '', copied: false, panel: panelOn() }; },
    methods: {
      start: function () {
        if (this.panel) { this.open = !this.open; return; }
        this.open = !this.open;
        this.copied = false;
        if (this.open) {
          if (!this.campaign) this.campaign = campaignSlug(this.title);
          var self = this;
          this.$nextTick(function () { if (self.$refs.box) self.$refs.box.select(); });
        }
      },
      copy: function () {
        var self = this;
        copyText(shareUrl(this.storyId, this.campaign)).then(function () {
          self.copied = true;
          setTimeout(function () { self.copied = false; self.open = false; }, 1800);
        });
      }
    },
    template:
      '<span class="share-link">' +
      '<button type="button" class="story-edit-btn share-link-btn" :aria-expanded="open ? \'true\' : \'false\'" @click="start">' +
      '{{ panel ? \'Share\' : (copied ? \'Copied\' : \'Share link\') }}</button>' +
      '<share-panel v-if="panel && open" :story-id="storyId" :title="title" @close="open = false"></share-panel>' +
      '<span class="share-link-box" v-if="!panel && open && !copied">' +
      '<label>campaign <input ref="box" v-model="campaign" spellcheck="false" @keydown.enter.prevent="copy" @keydown.esc="open = false"></label>' +
      '<button type="button" class="story-edit-btn" @click="copy">Copy</button>' +
      '</span></span>'
  };

  // The round Facebook "f" on a story: one click copies the same link as
  // the Share link button, with its default campaign word. placement
  // "hero" sits in the top-right corner of the story's video or picture;
  // "inline" sits by the Share link button (a story with no video or
  // picture). Clicks stop here, so they never reach the video under it.
  // If the copy is refused, the link is shown in a box to copy by hand.
  var FB_PATH = 'M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.2v3.2H10V21h3.4z';
  var fbComponent = {
    components: { 'share-panel': panelComponent },
    props: { storyId: String, title: String, placement: { type: String, default: 'hero' } },
    data: function () { return { msg: '', manual: '', open: false, panel: panelOn() }; },
    methods: {
      copy: function () {
        if (this.panel) { this.open = !this.open; return; }
        var url = shareUrl(this.storyId, campaignSlug(this.title));
        var self = this;
        self.manual = '';
        copyText(url).then(function (ok) {
          if (ok) {
            self.msg = 'Link copied – paste it into Facebook';
            clearTimeout(self.timer);
            self.timer = setTimeout(function () { self.msg = ''; }, 2600);
          } else {
            self.msg = '';
            self.manual = url;
            self.$nextTick(function () { var b = self.$refs.manualBox; if (b) { b.focus(); b.select(); } });
          }
        });
      }
    },
    template:
      '<span class="fb-share" :class="\'fb-share-\' + placement" @click.stop @pointerdown.stop @mousedown.stop @touchstart.stop @dblclick.stop>' +
      '<button type="button" class="fb-share-btn" :title="panel ? \'Share on Facebook\' : \'Copy Facebook link\'" :aria-label="panel ? \'Share on Facebook\' : \'Copy Facebook link\'" :aria-expanded="panel ? (open ? \'true\' : \'false\') : null" @click.stop.prevent="copy">' +
      '<span class="fb-share-dot" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="#fff" d="' + FB_PATH + '"/></svg></span>' +
      '</button>' +
      '<share-panel v-if="panel && open" :story-id="storyId" :title="title" @close="open = false"></share-panel>' +
      '<span class="fb-share-msg" role="status" v-if="msg">{{ msg }}</span>' +
      '<span class="fb-share-manual" v-if="manual">' +
      '<input ref="manualBox" readonly :value="manual" aria-label="Facebook link: copy it by hand" @focus="$event.target.select()">' +
      '<button type="button" class="story-edit-btn" aria-label="Close" @click="manual = \'\'">×</button>' +
      '</span></span>'
  };

  return {
    SITE: SITE, ALIASES: ALIASES, resolveId: resolveId, aliasesOf: aliasesOf,
    sameStory: sameStory, findStory: findStory,
    slug: slug, campaignSlug: campaignSlug, sharePagePath: sharePagePath, shareUrl: shareUrl, feedHref: feedHref,
    copyText: copyText, component: component, fbComponent: fbComponent,
    panelComponent: panelComponent, firstSentence: firstSentence, plainText: plainText,
    cleanShareUrl: cleanShareUrl, debuggerUrl: debuggerUrl, PANEL_CAMPAIGN: PANEL_CAMPAIGN
  };
});
