// "Tell it": speak a story instead of typing it (Dec 16, 2026).
//
// A Vue component for the story text box in Add a Story (lifeline.html's
// story dialog and view/story-new.html):
//
//   <tell-it ref="tellIt" target="sm-desc"></tell-it>
//
// - A tip on the computer's own dictation (Fn twice on a Mac, Windows + H).
// - A 🎤 "Tell it" button: the browser's speech recognition writes the
//   words into the text box at the cursor, while it listens. It restarts
//   itself after silences until "stop" is clicked, so a long story isn't
//   cut off. Spoken "period", "comma", "question mark", "new paragraph"
//   (and a few more) become punctuation. It only ever inserts: it never
//   replaces text, and the box can be edited at any time.
// - While it listens, the voice is also recorded (MediaRecorder, webm/opus)
//   on this computer. "Keep my recording" (on by default) decides whether
//   the page saves it with the story: takeRecordings() gives the page the
//   recordings to save (none when unchecked). Nothing is uploaded here.
// - Where the browser can turn speech into text on the computer itself
//   (Chrome's on-device speech recognition), that is used and the button
//   says so; otherwise a one-time note says the browser's online service
//   does the converting.
// - Without speech recognition (Firefox, Safari), only the tip shows.
(function (root) {
  'use strict';

  var SR = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  var NOTE_KEY = 'storyhold.tellItOnlineNoted';

  function lang() {
    var l = (root.navigator && (root.navigator.language || (root.navigator.languages || [])[0])) || 'en-US';
    return /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(l) ? l : 'en-US';
  }

  // ---- Spoken punctuation ----
  // Longest phrases first. Each turns into its mark; marks that end a
  // sentence make the next word start with a capital.
  var SPOKEN = [
    [/\s*\bnew paragraph\b\s*/gi, '\n\n'],
    [/\s*\b(?:new line|next line)\b\s*/gi, '\n'],
    [/\s*\b(?:question mark)\b/gi, '?'],
    [/\s*\b(?:exclamation (?:point|mark))\b/gi, '!'],
    [/\s*\b(?:full stop|period)\b/gi, '.'],
    [/\s*\bcomma\b/gi, ','],
    [/\s*\bsemicolon\b/gi, ';'],
    [/\s*\bcolon\b/gi, ':'],
    [/\s*\b(?:dash)\b/gi, ' –'],
    [/\s*\bopen quote\b\s*/gi, ' “'],
    [/\s*\b(?:close quote|end quote|unquote)\b/gi, '”']
  ];
  function punctuate(text) {
    var t = ' ' + String(text || '') + ' ';
    SPOKEN.forEach(function (p) { t = t.replace(p[0], p[1]); });
    t = t
      .replace(/[ \t]+([.,;:?!”])/g, '$1')        // no space before a mark
      .replace(/([.,;:?!])(?=[^\s.,;:?!”\n])/g, '$1 ') // one space after it
      .replace(/“\s+/g, '“')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/[ \t]{2,}/g, ' ');
    return t.replace(/^ +| +$/g, '');
  }
  // Capital letters after a sentence ends (and at the start of a line).
  function capitalize(text, atStart) {
    var out = '', up = atStart;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (up && /[a-z]/.test(c)) { out += c.toUpperCase(); up = false; continue; }
      if (/[A-Za-z0-9]/.test(c)) up = false;
      out += c;
      if (/[.?!\n]/.test(c)) up = true;
    }
    return out;
  }

  // The words to put in at pos in value: spacing and a capital letter that
  // fit what is already around them.
  function fitted(value, pos, words) {
    var text = punctuate(words);
    if (!text) return '';
    var before = value.slice(0, pos);
    var last = before.replace(/[ \t]+$/, '').slice(-1);
    var startsSentence = !last || /[.?!\n]/.test(last);
    text = capitalize(text, startsSentence);
    var needsSpace = before && !/\s$/.test(before) && !/^[\n.,;:?!”]/.test(text);
    if (needsSpace) text = ' ' + text;
    var after = value.slice(pos, pos + 1);
    if (after && /^[A-Za-z0-9“]/.test(after) && !/[\s]$/.test(text)) text += ' ';
    return text;
  }

  // ---- Can the browser convert speech on this computer? ----
  // Chrome's on-device speech recognition: SpeechRecognition.available()
  // with processLocally (newer) or mode 'ondevice-only' (its first form).
  // Resolves 'local' (ready on this computer), 'downloadable' (Chrome can
  // fetch the language pack), or 'online'.
  var localCheck = null;
  function checkLocal() {
    if (localCheck) return localCheck;
    localCheck = (async function () {
      if (!SR || typeof SR.available !== 'function') return 'online';
      // Only ask in the form this browser understands: an option it doesn't
      // know is ignored, and then "available" would only mean the online
      // service is there.
      var proto = SR.prototype || {};
      var opts = ('processLocally' in proto) ? { langs: [lang()], processLocally: true }
        : ('mode' in proto) ? { langs: [lang()], mode: 'ondevice-only' } : null;
      if (!opts) return 'online';
      try {
        var a = await SR.available(opts);
        if (a === 'available') return 'local';
        if (a === 'downloadable' || a === 'downloading') return 'downloadable';
      } catch (e) { /* online then */ }
      return 'online';
    })();
    return localCheck;
  }

  // Its look, shared by every page that uses it (site colors, with
  // fallbacks for pages that don't define them).
  function addStyles() {
    if (!root.document || root.document.getElementById('tell-it-css')) return;
    var css = root.document.createElement('style');
    css.id = 'tell-it-css';
    css.textContent =
      '.tell-it{margin-top:6px;display:flex;flex-direction:column;gap:5px}' +
      '.tell-it-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.tell-it-btn{font:inherit;font-size:.82rem;padding:5px 14px;border-radius:16px;border:1px solid var(--accent,var(--brass,#BCDBFF));background:var(--card,#fff);color:#1F3557;cursor:pointer}' +
      '.tell-it-btn:hover{background:var(--accent-soft,#EAF3FF)}' +
      '.tell-it-btn.listening{background:#B42318;border-color:#B42318;color:#fff}' +
      '.tell-it-where,.tell-it-time{font-family:"JetBrains Mono",monospace;font-size:.7rem;color:var(--ink-soft,#57606A)}' +
      '.tell-it-link{font:inherit;font-size:.74rem;background:none;border:none;padding:0;color:#1F3557;text-decoration:underline;cursor:pointer}' +
      '.tell-it-interim{font-family:Lora,serif;font-size:.9rem;color:#8A8F96;font-style:italic;min-height:1.3em}' +
      '.tell-it-note{font-size:.76rem;color:var(--ink-soft,#57606A);background:var(--accent-soft,#EAF3FF);padding:5px 8px;border-radius:5px}' +
      '.tell-it-error{font-size:.78rem;color:var(--bad,#CF222E)}' +
      '.tell-it-keep{font-size:.8rem;display:flex;align-items:center;gap:6px;flex-wrap:wrap;text-transform:none;letter-spacing:0;font-weight:400}' +
      '.tell-it-keep-note{color:var(--ink-soft,#57606A);font-size:.74rem}' +
      '.tell-it-tip{font-size:.72rem;color:var(--ink-soft,#57606A)}';
    root.document.head.appendChild(css);
  }

  var component = {
    props: {
      target: { type: String, required: true },     // the textarea's id
      tip: { type: Boolean, default: true }
    },
    data: function () {
      return {
        supported: !!SR,
        listening: false,
        interim: '',
        error: '',
        where: 'checking',          // 'local' | 'downloadable' | 'online'
        showOnlineNote: false,
        installing: false,
        keep: true,
        takes: [],                  // recordings made in this dialog: [{ blob, mime, seconds }]
        recordingSeconds: 0
      };
    },
    computed: {
      isMac: function () { return /Mac/.test((root.navigator && (root.navigator.platform || root.navigator.userAgent)) || ''); },
      buttonLabel: function () {
        if (this.listening) return '● Listening — click to stop';
        return '🎤 Tell it';
      },
      takenSeconds: function () { return this.takes.reduce(function (n, t) { return n + (t.seconds || 0); }, 0); }
    },
    created: function () {
      var self = this;
      addStyles();
      if (this.supported) checkLocal().then(function (w) { self.where = w; });
    },
    beforeUnmount: function () { this.stop(); },
    methods: {
      box: function () { return root.document.getElementById(this.target); },
      toggle: function () { if (this.listening) this.stop(); else this.start(); },

      start: async function () {
        var box = this.box();
        if (!box || !SR) return;
        this.error = '';
        // Where the words go: the cursor if the box has it, else the end.
        this.pos = root.document.activeElement === box ? box.selectionEnd : box.value.length;
        var self = this;
        this.onMove = function () { if (root.document.activeElement === box) self.pos = box.selectionEnd; };
        box.addEventListener('keyup', this.onMove);
        box.addEventListener('mouseup', this.onMove);
        box.addEventListener('input', this.onTyped = function (e) { if (!e.isTellIt) self.onMove(); });

        if (this.where === 'online' && !this.noteSeen()) this.showOnlineNote = true;

        // The recording, on this computer only.
        try {
          this.stream = await root.navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (e) {
          this.error = (e && e.name === 'NotAllowedError')
            ? 'The browser wasn’t allowed to use the microphone. Allow it in the address bar (the camera/microphone icon), then try again.'
            : 'The microphone couldn’t be opened: ' + (e && e.message || e);
          this.cleanupBox();
          return;
        }
        this.startRecorder();

        this.listening = true;
        this.wanted = true;
        this.startRecognition();
      },

      startRecognition: function () {
        var self = this;
        var rec = new SR();
        rec.lang = lang();
        rec.continuous = true;
        rec.interimResults = true;
        if (this.where === 'local') {
          try { if ('processLocally' in rec) rec.processLocally = true; else rec.mode = 'ondevice-only'; } catch (e) { /* online then */ }
        }
        rec.onresult = function (ev) {
          var interim = '';
          for (var i = ev.resultIndex; i < ev.results.length; i++) {
            var r = ev.results[i];
            if (r.isFinal) self.insert(r[0].transcript);
            else interim += r[0].transcript;
          }
          self.interim = punctuate(interim);
        };
        rec.onerror = function (ev) {
          var e = ev && ev.error;
          if (e === 'no-speech' || e === 'aborted') return;   // silence: onend restarts it
          if (e === 'not-allowed' || e === 'service-not-allowed') {
            self.error = 'Speech recognition isn’t allowed in this browser. You can still type, or use the computer’s own dictation (see the tip).';
            self.wanted = false;
          } else if (e === 'network') {
            self.error = 'The browser’s speech service couldn’t be reached (no internet?). What you said so far is in the box.';
            self.wanted = false;
          } else if (e === 'language-not-supported') {
            self.error = 'Speech recognition doesn’t support this language here.';
            self.wanted = false;
          } else self.error = 'Speech recognition stopped: ' + e;
        };
        rec.onend = function () {
          self.interim = '';
          // It stops by itself after a silence: start again until "stop".
          if (self.wanted) {
            clearTimeout(self.restartTimer);
            self.restartTimer = setTimeout(function () { if (self.wanted) self.startRecognition(); }, 250);
          } else self.finish();
        };
        this.rec = rec;
        try { rec.start(); }
        catch (e) { this.error = 'Speech recognition couldn’t start: ' + (e && e.message || e); this.wanted = false; this.finish(); }
      },

      stop: function () {
        this.wanted = false;
        clearTimeout(this.restartTimer);
        if (this.rec) { try { this.rec.stop(); } catch (e) { /* already stopped */ } }
        else this.finish();
        // If recognition doesn't report its end, finish anyway.
        var self = this;
        setTimeout(function () { if (self.listening) self.finish(); }, 1500);
      },

      finish: function () {
        if (!this.listening && !this.recorder) return;
        this.listening = false;
        this.interim = '';
        this.rec = null;
        if (this.recorder && this.recorder.state !== 'inactive') { try { this.recorder.stop(); } catch (e) { /* done */ } }
        else this.releaseMic();
        this.cleanupBox();
      },

      cleanupBox: function () {
        var box = this.box();
        if (box && this.onMove) {
          box.removeEventListener('keyup', this.onMove);
          box.removeEventListener('mouseup', this.onMove);
          box.removeEventListener('input', this.onTyped);
        }
      },

      releaseMic: function () {
        if (this.stream) { this.stream.getTracks().forEach(function (t) { t.stop(); }); this.stream = null; }
        clearInterval(this.clock);
      },

      startRecorder: function () {
        var self = this;
        if (!root.MediaRecorder) return;
        var mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(function (m) { return root.MediaRecorder.isTypeSupported(m); }) || '';
        var chunks = [];
        var rec;
        try { rec = new root.MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined); }
        catch (e) { return; }
        var began = Date.now();
        this.recordingSeconds = 0;
        this.clock = setInterval(function () { self.recordingSeconds = Math.round((Date.now() - began) / 1000); }, 1000);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          var blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] });
          if (blob.size) self.takes.push({ blob: blob, mime: blob.type, seconds: Math.round((Date.now() - began) / 1000) });
          self.recorder = null;
          self.releaseMic();
        };
        rec.start(1000);
        this.recorder = rec;
      },

      // Puts final words into the box at the cursor and moves the cursor on.
      insert: function (words) {
        var box = this.box();
        if (!box) return;
        var pos = Math.min(this.pos == null ? box.value.length : this.pos, box.value.length);
        var text = fitted(box.value, pos, words);
        if (!text) return;
        box.setRangeText(text, pos, pos, 'end');
        this.pos = pos + text.length;
        if (root.document.activeElement === box) box.setSelectionRange(this.pos, this.pos);
        var ev = new Event('input', { bubbles: true });
        ev.isTellIt = true;
        box.dispatchEvent(ev);
      },

      noteSeen: function () { try { return root.localStorage.getItem(NOTE_KEY) === '1'; } catch (e) { return false; } },
      closeNote: function () { this.showOnlineNote = false; try { root.localStorage.setItem(NOTE_KEY, '1'); } catch (e) { /* fine */ } },

      // Chrome can fetch its speech pack for this language, to convert on
      // this computer from then on.
      installLocal: async function () {
        if (!SR || typeof SR.install !== 'function') return;
        this.installing = true;
        try {
          var proto = SR.prototype || {};
          var ok = await SR.install(('processLocally' in proto) ? { langs: [lang()], processLocally: true } : { langs: [lang()], mode: 'ondevice-only' });
          localCheck = null;
          this.where = ok ? 'local' : await checkLocal();
        } catch (e) { this.error = 'The speech pack couldn’t be installed: ' + (e && e.message || e); }
        this.installing = false;
      },

      // For the page's save: the recordings to keep (none when "Keep my
      // recording" is off), then cleared.
      takeRecordings: function () {
        var out = this.keep ? this.takes.slice() : [];
        this.takes = [];
        return out;
      },
      reset: function () { this.stop(); this.takes = []; this.keep = true; this.error = ''; }
    },
    template:
      '<div class="tell-it">' +
      '<div class="tell-it-row" v-if="supported">' +
      '<button type="button" class="tell-it-btn" :class="{listening: listening}" :aria-pressed="listening ? \'true\' : \'false\'" @click="toggle">{{ buttonLabel }}</button>' +
      '<span class="tell-it-where" v-if="!listening && where === \'local\'">processed on this computer</span>' +
      '<button type="button" class="tell-it-link" v-if="!listening && where === \'downloadable\'" :disabled="installing" @click="installLocal" title="Chrome downloads its speech pack for this language once; after that, speech is turned into text on this computer.">{{ installing ? \'Installing…\' : \'Process speech on this computer\' }}</button>' +
      '<span class="tell-it-time" v-if="listening && recordingSeconds">{{ Math.floor(recordingSeconds / 60) }}:{{ String(recordingSeconds % 60).padStart(2, \'0\') }}</span>' +
      '</div>' +
      '<div class="tell-it-interim" v-if="listening" aria-live="polite">{{ interim || \'Listening… say “period”, “comma”, “question mark” or “new paragraph” for punctuation.\' }}</div>' +
      '<div class="tell-it-note" v-if="showOnlineNote">Your browser converts speech to text using its online service; the recording itself stays on your computer. <button type="button" class="tell-it-link" @click="closeNote">OK</button></div>' +
      '<div class="tell-it-error" v-if="error" role="alert">{{ error }}</div>' +
      '<label class="tell-it-keep" v-if="supported && (takes.length || listening)"><input type="checkbox" v-model="keep"> Keep my recording' +
      '<span v-if="takenSeconds"> ({{ Math.floor(takenSeconds / 60) }}:{{ String(takenSeconds % 60).padStart(2, \'0\') }})</span>' +
      '<span class="tell-it-keep-note"> — saved with the story in your Storyhold folder</span></label>' +
      '<div class="field-note tell-it-tip" v-if="tip">Tip: you can speak instead of typing — on a Mac press the Fn (🌐) key twice; on Windows press Windows + H.</div>' +
      '</div>'
  };

  root.StoryholdTellIt = { component: component, punctuate: punctuate, capitalize: capitalize, fitted: fitted, checkLocal: checkLocal, supported: !!SR };
  if (typeof module === 'object' && module.exports) module.exports = root.StoryholdTellIt;
})(typeof window !== 'undefined' ? window : globalThis);
