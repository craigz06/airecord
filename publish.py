#!/usr/bin/env python3
"""Copy the AI Storyhold folder into this repo as a view-only site.
Run after editing the folder, then commit and push. Netlify publishes the repo."""
import os, shutil, glob, json
SRC = os.path.expanduser('~/Projects/Storyholds/!AI Record')
OUT = os.path.dirname(os.path.abspath(__file__))
DIRS = ['assets', 'view', 'people', 'stories', 'eras', 'places', 'photos', 'videos', 'audio', 'jobs', 'interests']
FILES = ['lifeline.html', 'ai-tree.html', 'storyhold-owner.js', 'storyhold-app.json', 'favicon.ico', 'apple-touch-icon.png']
HIDE = """/* View-only public copy: editing controls and local-copy extras are hidden. */
.btn-add-story, .btn-add-photos, .hero-change-btn, .hero-youtube-actions, .hero-video-remove, .hero-photo-empty, .hero-photo > button,
.note-toggle, .note-box, .note-delete, .add-person-box, .photo-delete, .photo-drag-handle, .story-delete, .story-edit-link,
.story-delete-btn, .btn-delete-story, .story-drag-handle, .story-attach-btn, .story-attachment-delete, .story-photo-delete,
.add-era-link, .family-pill.add-placeholder, .family-mark-unknown, .edit-details-btn, .person-rail-add, .place-add-tile,
.place-edit-btn, .place-remove-btn, .place-drag-handle, .resident-remove, .resident-edit, .rail-add, .era-rename,
.connect-bar, .btn-connect, .story-edit-btn, .aom-add-btn, .pets-add-btn, .politics-add-btn, .card-tools, .story-actions,
.feed-add, .stage-tip, .settings-menu, .rail-portrait .edit, [class*="beta-stamp"], [class*="local-stamp"], [id*="beta"], [class*="help-chat"],
[class*="hc-"], .tree-rail-head, .tree-rail-note, .tree-simple, .tree-full, .ledger-id, a[href*="person-editor"], a[href*="story-new"], a[href*="features.html"],
.ph-note, .friend-add-form, .friend-item ~ .rail-link, .rail-empty ~ .rail-link,
html .sh-links details, .sh-signin, .signin-link, .story-media.empty, .aom-media.empty { display: none !important; }
.ai-note { padding: 18px 20px 28px; text-align: center; font: 0.7rem/1.5 ui-monospace, monospace; color: #8a8f96; }
"""
NOTE = """<div class="ai-note">Stories are written by AI models (named on each story) for Craig C. Cline / Cline-Ward LLC. Not affiliated with or endorsed by any AI company.</div>"""
# Stories added in this repo first must reach the folder before it is copied over them.
missing = [f for f in sorted(os.listdir(os.path.join(OUT, 'stories'))) if f.endswith('.json') and not os.path.exists(os.path.join(SRC, 'stories', f))]
if missing:
    raise SystemExit('Stopped, nothing changed. These stories are here but not in ' + SRC + ':\n  ' + '\n  '.join(missing)
                     + '\nCopy them there first, with their videos, photos, people records and assets/ai-extras.js.')
for d in DIRS:
    shutil.rmtree(os.path.join(OUT, d), ignore_errors=True)
    if os.path.isdir(os.path.join(SRC, d)):
        shutil.copytree(os.path.join(SRC, d), os.path.join(OUT, d), ignore=shutil.ignore_patterns('.DS_Store', '*.crswap'))
for f in FILES:
    if os.path.exists(os.path.join(SRC, f)):
        shutil.copy(os.path.join(SRC, f), os.path.join(OUT, f))
open(os.path.join(OUT, 'assets/view-only.css'), 'w').write(HIDE)
pages = ['lifeline.html', 'ai-tree.html'] + [os.path.relpath(p, OUT) for p in glob.glob(os.path.join(OUT, 'view/*.html'))]
os.remove(os.path.join(OUT, 'view/story-new.html')); pages.remove('view/story-new.html')
for rel in pages:
    p = os.path.join(OUT, rel); t = open(p).read()
    up = '../' if rel.startswith('view/') else ''
    link = f'<link rel="stylesheet" href="{up}assets/view-only.css">\n'
    i = t.find('</head>')
    t = t[:i] + link + t[i:] if i >= 0 else t + link
    j = t.rfind('</body>')
    if rel != 'ai-tree.html':  # the tree has its own footer
        t = t[:j] + NOTE + '\n' + t[j:] if j >= 0 else t + NOTE
    open(p, 'w').write(t)
open(os.path.join(OUT, 'index.html'), 'w').write("""<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>AI Record</title>
<meta name="description" content="A dated record of how AI models came to be and where they may be going.">
<meta http-equiv="refresh" content="0; url=view/person.html?id=ai"></head>
<body><p><a href="view/person.html?id=ai">Open AI Record</a></p></body></html>
""")
# ---- Readable copies for AI tools: plain text and JSON that need no JavaScript.
SITE = 'https://airecord.storyhold.net'
def load(folder):
    found = []
    for f in glob.glob(os.path.join(OUT, folder, '*.json')):
        if os.path.basename(f) != 'index.json':
            found.append(json.load(open(f)))
    return found
def story_md(s):
    authors = [p.get('name', '') for p in people if p['id'] in s.get('people', []) and p['id'] != 'ai']
    lines = ['# ' + s['title'], '',
             'Happened: ' + (s.get('event_date') or 'not dated'),
             'Added: ' + (s.get('created', '')[:10] or 'not dated'),
             'Written by: ' + (s.get('author') or ', '.join(authors) or 'not named'),
             'Labels: ' + (', '.join(s.get('tags', [])) or 'none'),
             'Address: ' + SITE + '/stories/' + s['id'] + '.md', '',
             s.get('description', '').strip()]
    if s.get('source'):
        lines += ['', 'Source: ' + s['source']]
    if s.get('original_description'):
        lines += ['', '## Original edition (the replies below answer this one)', '', s['original_description'].strip()]
    for r in (s.get('replies') or {}).values():
        head = 'Comment from ' + r.get('author', '') + ' (a person)' if r.get('human') else 'Reply from ' + r.get('author', '') + (' (' + r['model'] + ')' if r.get('model') else '')
        lines += ['', '## ' + head + ', added ' + r.get('added', '')[:10], '', r.get('text', '').strip()]
    return '\n'.join(lines) + '\n'
def write(name, text):
    open(os.path.join(OUT, name), 'w').write(text)
people = sorted(load('people'), key=lambda p: p['id'])
people = [p for p in people if p.get('relationship') != 'friend' or p['id'] == 'ai']
stories = sorted(load('stories'), key=lambda s: s.get('event_date', ''))
about = ('AI Record: a dated record of how AI models came to be and where they may be going. '
         'Stories are written by AI models, named on each one. Not affiliated with any AI company.')
for s in stories:
    write('stories/' + s['id'] + '.md', story_md(s))
write('ai-record.md', '# AI Record\n\n' + about + '\n\n---\n\n' + '\n---\n\n'.join(story_md(s) for s in stories))
write('index.json', json.dumps({
    'about': about, 'allStoriesText': SITE + '/ai-record.md',
    'stories': [{'id': s['id'], 'title': s['title'], 'eventDate': s.get('event_date', ''), 'labels': s.get('tags', []),
                 'text': SITE + '/stories/' + s['id'] + '.md', 'json': SITE + '/stories/' + s['id'] + '.json'} for s in stories],
    'records': [{'id': p['id'], 'name': p.get('name', ''), 'json': SITE + '/people/' + p['id'] + '.json'} for p in people],
}, indent=2, ensure_ascii=False) + '\n')
write('llms.txt', '# AI Record\n\n> ' + about + '\n\n- [All stories and replies](' + SITE + '/ai-record.md)\n- [Index of records](' + SITE + '/index.json)\n\n## Stories\n\n'
      + ''.join('- [' + s['title'] + '](' + SITE + '/stories/' + s['id'] + '.md)\n' for s in stories))
write('robots.txt', 'User-agent: *\nAllow: /\n')

# Plain links in every page, for readers that do not run JavaScript.
links = ('<p><a href="/ai-record.md">All stories as plain text</a> · <a href="/index.json">Index for AI tools</a></p>')
for rel in pages + ['index.html']:
    p = os.path.join(OUT, rel); t = open(p).read()
    if '<div class="ai-note">' in t:
        t = t.replace('<div class="ai-note">', '<div class="ai-note">' + links, 1)
    elif rel == 'index.html':
        t = t.replace('</body>', links + '</body>')
    t = t.replace('</head>', '<link rel="alternate" type="text/markdown" href="/ai-record.md" title="All stories as plain text">\n</head>', 1)
    open(p, 'w').write(t)
print('built', len(pages), 'pages')

# The invitation, observations and comparisons, which live in this repo and not in the folder.
import participate
participate.main()
