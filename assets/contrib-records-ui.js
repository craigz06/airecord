// The "Contributed records" section of editor/import-review.html. All the
// reading and writing is in assets/contrib-records.js.
(function () {
  'use strict';
  const { ref, reactive, watch } = Vue;

  const FIELD_NAMES = { placesLived: 'Places lived', era_id: 'Era', passed_to: 'Passed to', youtube_url: 'YouTube link', hero_video: 'Hero video', event_date: 'Event date', sort_order: 'Order' };
  const label = k => FIELD_NAMES[k] || (k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' '));
  function show(v) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '(empty)';
    if (Array.isArray(v)) return v.map(show).join('\n');
    if (typeof v === 'object') return Object.keys(v).filter(k => v[k] !== '').map(k => label(k) + ': ' + show(v[k])).join('; ') || '(empty)';
    return String(v);
  }
  // What a new record would add, field by field.
  function contents(item) {
    const skip = ['id', 'edited_by', 'edited_at', 'residences', 'place_card_photos', 'residents', 'placesLived'];
    const rows = Object.keys(item.record || {}).filter(k => !skip.includes(k))
      .map(k => ({ name: label(k), value: show(item.record[k]) })).filter(r => r.value !== '(empty)');
    if (item.newStays) rows.push({ name: 'Places lived', value: show(item.newStays) });
    return rows;
  }

  window.StoryholdContribUI = {
    props: { root: { type: Object, default: null } },
    emits: ['changed'],
    template: `
    <section class="cr">
      <h2 class="cr-title">Contributed Records</h2>
      <p class="hero-sub">
        People, places, stories and photos from someone else’s copy of Storyhold. For a family member’s changes, drop the zip
        they sent in the box below. Everything clear-cut goes straight into your records and is listed under What changed;
        only what needs you (both of you changed the same thing, a place you may already have, a broken record) waits below as a card. (A folder of records can also go straight into
        <code>contributions/inbox/records/</code>.) Loading and opening this list change none of your records. They change
        only when you accept something, one record at a time. Decide places first, then people, then stories.
      </p>
      <div class="sources cr-sources">
        <div class="dropzone" :class="{'drag-over': dragOver}" @click="$refs.packageInput.click()"
             @dragover.prevent="dragOver = true" @dragleave="dragOver = false" @drop.prevent="onDrop">
          <div>{{ busy ? 'Reading changes…' : 'Drop family changes .zip here, or click to browse' }}</div>
          <div class="dz-sub">From a family member’s “Send my changes”.</div>
          <input type="file" accept=".zip,application/zip" ref="packageInput" :disabled="busy" @change="loadPackage">
        </div>
      </div>
      <div class="entry-error" v-if="error">{{ error }}</div>
      <div class="cr-message" v-if="message">{{ message }}</div>
      <div class="cr-changed" v-if="changed.length">
        <h3 class="cr-sub">What changed</h3>
        <ul><li v-for="(c, i) in changed" :key="i"><b>{{ c.what }}</b> {{ c.title }}<span v-if="c.fields"> — {{ c.fields }}</span><span class="cr-by" v-if="c.by"> · by {{ c.by }}</span></li></ul>
      </div>
      <p class="cr-empty" v-if="!root">Connect your Storyhold folder to see what is waiting.</p>
      <template v-else>
        <div class="cr-actions">
          <button type="button" class="btn-connect" @click="load" :disabled="busy">{{ busy ? 'Working…' : 'Reload list' }}</button>
        </div>
        <p class="cr-empty" v-if="loaded && !submissions.length">Nothing is waiting.</p>
        <div v-for="sub in submissions" :key="sub.name">
          <h3 class="cr-sub">{{ sub.name }} <span>{{ sub.items.length }} waiting</span></h3>
          <div class="entry-card cr-card" v-for="item in sub.items" :key="item.key" :data-key="item.key">
            <div class="entry-kicker">{{ item.type }} · {{ item.kind === 'new' ? 'new' : item.kind === 'changed' ? 'changes yours' : item.kind === 'same' ? 'nothing new' : 'can’t be used' }}<template v-if="item.from"> · from {{ item.from }}</template></div>
            <div class="cr-name">{{ item.title }}</div>
            <div class="cr-who" v-if="item.family">{{ item.family.kind === 'new' ? 'Added' : 'Edited' }} by {{ item.family.operator.name }}<template v-if="item.family.edited_at"> on {{ when(item.family.edited_at) }}</template> · copy made {{ when(item.family.snapshot.created) }}<b v-if="item.family.edited"> · reworded by you</b></div>
            <div class="cr-warn" v-for="w in item.warnings" :key="w">⚠ {{ w }}</div>
            <div class="cr-block" v-for="b in item.blockers" :key="b">{{ b }}</div>
            <dl class="cr-new" v-if="item.kind === 'new'">
              <template v-for="row in contents(item)" :key="row.name"><dt>{{ row.name }}</dt><dd>{{ row.value }}</dd></template>
            </dl>
            <div class="cr-change" :class="{ conflict: f.conflict }" v-for="f in item.fields" :key="f.name">
              <label><input type="checkbox" v-model="ticks[item.key][f.name]"> <strong>{{ label(f.name) }}</strong> <em v-if="f.note">{{ f.note }}</em></label>
              <div class="cr-sides" :class="{ three: f.conflict }"><div v-if="f.conflict"><span>When their copy was made</span>{{ show(f.base) }}</div><div><span>Yours</span>{{ show(f.before) }}</div><div><span>{{ item.family ? 'Theirs, if accepted' : 'After approval' }}</span>{{ show(f.after) }}</div></div>
            </div>
            <div class="cr-files" v-if="item.media.length">Files: <span v-for="m in item.media" :key="m.dir + m.name">{{ m.name }} ({{ { new: 'will be copied', have: 'already yours', conflict: 'conflict', missing: 'missing', unsafe: 'unsafe' }[m.state] }}) </span></div>
            <div class="cr-editor" v-if="editing === item.key">
              <p>Change their wording, then press Save my wording. Nothing reaches your records until you accept.</p>
              <template v-if="item.kind === 'new'"><textarea v-model="drafts.record" rows="14" spellcheck="false" aria-label="The whole record"></textarea></template>
              <template v-else><label v-for="f in item.fields" :key="f.name">{{ label(f.name) }}<textarea v-model="drafts.fields[f.name].text" :rows="drafts.fields[f.name].json ? 5 : 3"></textarea></label></template>
              <div class="cr-actions">
                <button type="button" class="btn primary" :disabled="busy" @click="saveEdit(item)">Save my wording</button>
                <button type="button" class="btn" @click="editing = ''">Cancel</button>
              </div>
            </div>
            <div class="cr-actions">
              <template v-if="item.matches.length">
                <div class="cr-warn">You may already have this place:</div>
                <button type="button" class="btn" v-for="m in item.matches" :key="m.id" :disabled="busy || !!item.blockers.length" @click="decide(item, 'approve', m.id)">Use mine: {{ m.name }} ({{ m.why }})</button>
              </template>
              <button type="button" class="btn" :class="{ primary: !item.matches.length }" v-if="item.kind === 'new' || item.kind === 'changed'" :disabled="busy || !!item.blockers.length || (item.kind === 'changed' && !anyTicked(item))" @click="decide(item, 'approve')">{{ item.matches.length ? 'Create as a new place' : item.family ? (item.kind === 'new' ? 'Accept' : 'Accept ticked changes') : item.kind === 'new' ? 'Approve' : 'Approve ticked changes' }}</button>
              <button type="button" class="btn" v-if="item.family && (item.kind === 'new' || item.kind === 'changed') && editing !== item.key" :disabled="busy" @click="startEdit(item)">Edit then accept</button>
              <button type="button" class="btn" :disabled="busy" @click="decide(item, 'reject')">Reject</button>
            </div>
          </div>
        </div>
      </template>
    </section>`,
    setup(props, { emit }) {
      const submissions = ref([]);
      const changed = ref([]);   // what the last zip put in, for "What changed"
      const ticks = reactive({});
      const busy = ref(false);
      const loaded = ref(false);
      const error = ref('');
      const message = ref('');
      const describe = e => (e && e.message) ? e.message : String(e);
      const editing = ref('');
      const drafts = reactive({ record: '', fields: {} });
      const when = iso => { const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };

      const dragOver = ref(false);
      function onDrop(e) {
        dragOver.value = false;
        loadFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
      }
      async function loadPackage(e) {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        await loadFile(file);
      }
      // Also called by the page when a family zip is dropped in its own box.
      async function loadFile(file) {
        if (!file || busy.value) return;
        if (!props.root) { error.value = 'Connect your Storyhold folder first, then choose the zip again.'; return; }
        busy.value = true; error.value = ''; message.value = ''; changed.value = [];
        let failed = '', done = '';
        try {
          if (window.StoryholdOperators && !window.StoryholdOperators.isAdmin()) throw new Error('Only the admin can load family changes.');
          const result = await window.StoryholdChanges.load(props.root, await file.arrayBuffer(), window.JSZip);
          const { count: auto, held } = await acceptClear();
          done = result.manifest.operator.name + ': ' + auto + ' change(s) added to your records'
            + (held ? ', ' + held + ' waiting below for you' : '') + (result.skipped ? ', ' + result.skipped + ' already decided and left out' : '') + '.'
            + ((result.manifest.warnings || []).length ? ' Note: ' + result.manifest.warnings.join(' ') : '');
          if (auto) emit('changed');
        } catch (err) { console.error(err); failed = describe(err); }
        busy.value = false;
        await load();
        message.value = done;
        if (failed) error.value = failed;
      }
      function startEdit(item) {
        if (item.kind === 'new') drafts.record = JSON.stringify(item.record, null, 2);
        else drafts.fields = Object.fromEntries(item.fields.map(f => {
          const value = f.theirs, json = typeof value !== 'string';
          return [f.name, { json, text: json ? JSON.stringify(value, null, 2) : value }];
        }));
        editing.value = item.key;
      }
      async function saveEdit(item) {
        busy.value = true; error.value = ''; message.value = '';
        let failed = '';
        try {
          const values = item.kind === 'new' ? JSON.parse(drafts.record)
            : Object.fromEntries(Object.keys(drafts.fields).map(k => [k, drafts.fields[k].json ? JSON.parse(drafts.fields[k].text) : drafts.fields[k].text]));
          await window.StoryholdContrib.saveEdit(props.root, item, values);
          editing.value = '';
        } catch (e) { console.error(e); failed = item.title + ': ' + describe(e); }
        busy.value = false;
        if (!failed) await load();
        error.value = failed;
      }

      async function load() {
        if (!props.root) return;
        busy.value = true;
        error.value = '';
        try {
          const found = await window.StoryholdContrib.scan(props.root);
          found.forEach(s => s.items.forEach(item => {
            ticks[item.key] = Object.fromEntries(item.fields.map(f => [f.name, f.safe]));
          }));
          submissions.value = found;
          loaded.value = true;
        } catch (e) { console.error(e); error.value = 'Could not read the holding area: ' + describe(e); }
        busy.value = false;
      }
      const anyTicked = item => Object.values(ticks[item.key] || {}).some(Boolean);
      // Accepts every family item that needs no decision, in the order the
      // list shows (places, people, stories, photos), looking again after
      // each one since a story can wait on its person. Each is logged in
      // contributions/merge-log.jsonl as usual. Returns how many went in.
      function clearCut(item) {
        return item.family && !item.blockers.length && !item.matches.length
          && (item.kind === 'new' || (item.kind === 'changed' && item.fields.length && item.fields.every(f => f.safe && !f.conflict)));
      }
      async function acceptClear() {
        const Contrib = window.StoryholdContrib;
        const skip = new Set();
        let count = 0, held = 0;
        changed.value = [];
        for (;;) {
          const items = (await Contrib.scan(props.root)).flatMap(sub => sub.items);
          held = items.length;
          const next = items.find(i => clearCut(i) && !skip.has(i.key));
          if (!next) break;
          let ok = false;
          try {
            const result = await Contrib.approve(props.root, next, { fields: next.fields.map(f => f.name), choose: async () => null });
            ok = result.done;
          } catch (e) { console.warn('Left for review:', next.title, e); }
          if (!ok) { skip.add(next.key); continue; }
          count++;
          changed.value.push({
            what: (next.kind === 'new' ? 'Added ' : 'Updated ') + next.type.toLowerCase() + ':',
            title: next.title,
            fields: next.kind === 'changed' ? next.fields.map(f => label(f.name)).join(', ') : '',
            by: next.family.operator.name
          });
        }
        return { count, held };
      }
      async function decide(item, what, useExisting) {
        if (busy.value) return;
        if (what === 'reject' && !window.confirm('Reject “' + item.title + '”? The file moves to contributions/rejected/.')) return;
        busy.value = true;
        error.value = ''; message.value = '';
        let failed = '';
        try {
          const result = what === 'reject'
            ? await window.StoryholdContrib.reject(props.root, item)
            : await window.StoryholdContrib.approve(props.root, item, { useExisting, fields: Object.keys(ticks[item.key] || {}).filter(k => ticks[item.key][k]) });
          message.value = result.done ? item.title + ': ' + result.message : 'Cancelled. Nothing was saved.';
          if (result.done) emit('changed');
        } catch (e) { console.error(e); failed = item.title + ': ' + describe(e); }
        busy.value = false;
        await load();
        if (failed) error.value = failed;
      }
      watch(() => props.root, load, { immediate: true });
      return { changed, submissions, ticks, busy, loaded, error, message, load, decide, anyTicked, show, label, contents, loadPackage, loadFile, dragOver, onDrop, editing, drafts, startEdit, saveEdit, when };
    }
  };
})();
