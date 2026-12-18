#!/usr/bin/env python3
"""Copy the AI Storyhold folder into this repo as a view-only site.
Run after editing the folder, then commit and push. Netlify publishes the repo."""
import os, shutil, glob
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
print('built', len(pages), 'pages')
