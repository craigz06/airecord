#!/usr/bin/env python3
"""Copy the AI page of Craig's Storyhold into this site (Craig, January 1, 2027).

Craig writes the AI stories in his own Storyhold, on the AI page of
~/Projects/Storyholds/!Craig. This copies them here, so he never has to edit
two sites. Nothing is ever taken off the site:

- A story on the AI page that is not here yet is added, with its photos and videos.
- A story that changed in the folder is brought up to date here. If the site's copy
  was changed more recently than the folder's, the site's copy is kept and named.
- A story here that is not on the AI page (or was taken off it) stays here and is named.
- A reply on the site is never dropped: if the folder's copy lacks one, that story is kept as it is.
- Site-only details are kept: era, date, people, the "Written by" line and the
  replies-from part of it, which is rebuilt from the replies.
- Stories are numbered newest-added first.
- The AI page's own hero video follows the folder's (the old one stays in videos/).

    python3 from_storyhold.py            # dry run: says what it would do, changes nothing
    python3 from_storyhold.py --apply    # does it, then rebuilds the plain-text copies

Publish AI Record.command runs the dry run, asks, backs up the folder, applies,
runs the tests, commits and pushes (a push to main is the publish).
"""
import os, sys, json, glob, shutil

FOLDER = os.environ.get('STORYHOLD_FOLDER') or os.path.expanduser('~/Projects/Storyholds/!Craig')
OUT = os.path.dirname(os.path.abspath(__file__))
DROP = {'earlier_editions', 'seal', 'created_by', 'edited_by', 'edited_at'}   # never published
KEEP = {'era_id', 'event_date', 'people', 'author'}                           # the site's own values win
IGNORE = KEEP | {'sort_order', 'updated'}                                       # not counted as a change
DEFAULT_ERA = 'working-with-people'


def read(path):
    with open(path) as f:
        return json.load(f)


def save(path, data):
    with open(path, 'w') as f:
        f.write(json.dumps(data, indent=2, ensure_ascii=False) + '\n')


def when(value):
    """'2026-12-29' and '2026-12-29 17:43' as comparable text."""
    value = (value or '').replace('T', ' ')[:16]
    return value + ' 00:00' if len(value) == 10 else value


def site_date(value):
    """The site's dates are 2026-12-28; the folder may say 12.28.26 or 12/28/2026. Anything else: ''."""
    import re
    value = (value or '').strip()
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return value
    m = re.fullmatch(r'(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})', value)
    if not m:
        return ''
    month, day, year = int(m[1]), int(m[2]), int(m[3])
    year += 2000 if year < 100 else 0
    return f'{year:04d}-{month:02d}-{day:02d}' if 1 <= month <= 12 and 1 <= day <= 31 else ''


def clean(story):
    """The folder's story without the fields the site never shows."""
    s = {k: v for k, v in story.items() if k not in DROP}
    if s.get('replies'):
        s['replies'] = {rid: {k: v for k, v in r.items() if k not in DROP} for rid, r in s['replies'].items()}
    return s


def names(replies):
    out = []
    for r in sorted((replies or {}).values(), key=lambda r: r.get('added', '')):
        if r.get('author') and r['author'] not in out:
            out.append(r['author'])
    if len(out) <= 2:
        return ' and '.join(out)
    return ', '.join(out[:-1]) + ' and ' + out[-1]


def author_line(base, replies):
    who = names(replies)
    return base + ('; replies from ' + who if who else '')


def plan():
    ai = read(os.path.join(FOLDER, 'people', 'ai.json'))
    wanted = ai.get('stories', [])
    eras = {os.path.basename(p)[:-5] for p in glob.glob(os.path.join(OUT, 'eras', '*.json'))}
    here = {os.path.basename(p)[:-5] for p in glob.glob(os.path.join(OUT, 'stories', '*.json'))} - {'index'}
    steps, notes = [], []
    # data/story-eras.json picks a new story's era here: {"story-id": "era-id"}.
    chosen_path = os.path.join(OUT, 'data', 'story-eras.json')
    chosen = read(chosen_path) if os.path.exists(chosen_path) else {}
    for sid in wanted:
        src = os.path.join(FOLDER, 'stories', sid + '.json')
        if not os.path.exists(src):
            notes.append(f'"{sid}" is listed on the AI page but has no story file in the folder; skipped.')
            continue
        new = clean(read(src))
        old = read(os.path.join(OUT, 'stories', sid + '.json')) if sid in here else None
        if old is None:
            era = chosen.get(sid) or (new.get('era_id') if new.get('era_id') in eras else DEFAULT_ERA)
            new['era_id'] = era
            new['event_date'] = site_date(new.get('event_date')) or (new.get('created') or '')[:10]
            new['people'] = ['ai', 'craig-cline']
            new['author'] = author_line('Craig Cline', new.get('replies'))
            steps.append(('add', sid, new, f'era "{era}"'))
            continue
        for k in KEEP:
            if k in old:
                new[k] = old[k]
            else:
                new.pop(k, None)
        if '; replies from ' in (new.get('author') or ''):
            new['author'] = author_line(new['author'].split('; replies from ')[0], new.get('replies'))
        same = {k: v for k, v in new.items() if k not in IGNORE} == {k: v for k, v in old.items() if k not in IGNORE} \
            and new.get('author') == old.get('author')
        if same:
            continue
        lost = set((old.get('replies') or {})) - set((new.get('replies') or {}))
        if lost:
            notes.append(f'"{old["title"]}": the site has replies the folder lacks ({", ".join(sorted(lost))}); kept the site\'s copy.')
        elif when(old.get('updated')) > when(new.get('updated')):
            notes.append(f'"{old["title"]}": the site\'s copy is newer ({old.get("updated")}) than the folder\'s '
                         f'({new.get("updated")}); kept the site\'s copy.')
        elif not (new.get('description') or '').strip():
            notes.append(f'"{old["title"]}": the folder\'s copy has no text; kept the site\'s copy.')
        else:
            new['sort_order'] = old.get('sort_order')
            changed = sorted(k for k in set(new) | set(old) if k not in {'sort_order', 'updated'} and new.get(k) != old.get(k))
            steps.append(('update', sid, new, ', '.join(changed)))
    for sid in sorted(here - set(wanted)):
        notes.append(f'"{read(os.path.join(OUT, "stories", sid + ".json")).get("title", sid)}" is on the site but not on the AI page; left as it is.')
    return steps, notes


def hero_change():
    """The AI page's own hero video, when the folder's differs from the site's: (site's, folder's)."""
    mine = read(os.path.join(FOLDER, 'people', 'ai.json')).get('hero_video') or ''
    theirs = read(os.path.join(OUT, 'people', 'ai.json')).get('hero_video') or ''
    return (theirs, mine) if mine and mine != theirs else None


def media(story):
    """(folder path, site path) for each photo, video and poster the story uses that the site lacks or has differently."""
    out = []
    files = [('photos', p) for p in story.get('photos') or []]
    if story.get('hero_video'):
        files += [('videos', story['hero_video']), ('videos', os.path.splitext(story['hero_video'])[0] + '.poster.jpg')]
    for d, name in files:
        a, b = os.path.join(FOLDER, d, name), os.path.join(OUT, d, name)
        if not os.path.exists(a):
            if not os.path.exists(b):
                out.append((None, b))
            continue
        if not os.path.exists(b) or os.path.getsize(a) != os.path.getsize(b):
            out.append((a, b))
    return out


def renumber(changes):
    """Newest-added first, over every story on the site, taking the changes into account."""
    stories = {}
    for p in glob.glob(os.path.join(OUT, 'stories', '*.json')):
        if not p.endswith('index.json'):
            s = read(p); stories[s['id']] = s
    here = {sid for sid in stories if not any(kind == 'add' and sid == c for kind, c, _, _ in changes)}
    for _, sid, new, _ in changes:
        stories[sid] = new
    # Stories added at the same moment keep the order they have now; a new one goes first among them.
    order = sorted(stories.values(), key=lambda s: s['sort_order'] if isinstance(s.get('sort_order'), (int, float)) and s['id'] in here else -1)
    order = sorted(order, key=lambda s: s.get('created', ''), reverse=True)
    return {s['id']: i for i, s in enumerate(order)}, stories


def rebuild():
    """The plain-text copies, index, llms.txt and participate pages, as publish.py makes them,
    without copying a folder over the site (publish.py's own folder, !AI Record, is out of date)."""
    src = open(os.path.join(OUT, 'publish.py')).read()
    part = src[src.index("SITE = 'https://airecord.storyhold.net'"):src.index('# Plain links in every page')]
    sys.path.insert(0, OUT); os.chdir(OUT)
    exec(part, {'os': os, 'glob': glob, 'json': json, 'OUT': OUT})
    import participate
    participate.main()


def main():
    apply = '--apply' in sys.argv
    steps, notes = plan()
    order, stories = renumber(steps)
    moved = [sid for sid, i in order.items() if stories[sid].get('sort_order') != i]
    files = [(sid, m) for _, sid, new, _ in steps for m in media(new)]
    hero = hero_change()
    if hero:
        files += [('ai', m) for m in media({'hero_video': hero[1]})]
    print('From the AI page of', FOLDER, 'to', OUT)
    print()
    if hero:
        print('  AI page:    hero video ' + (hero[0] or 'none') + ' -> ' + hero[1])
    if not steps and not moved and not hero:
        print('Nothing to publish: the site already has everything on the AI page.')
    for kind, sid, new, what in steps:
        print(('  New story:  ' if kind == 'add' else '  Changed:    ') + new['title'] + (f'  ({what})' if what else ''))
    for sid, (a, b) in files:
        print('  Missing:    ' + os.path.relpath(b, OUT) + ' (not in the folder either)' if a is None else
              '  Copy:       ' + os.path.relpath(b, OUT))
    if moved and steps:
        print('  Order:      newest first, ' + str(len(moved)) + ' stories renumbered')
    for n in notes:
        print('  Note:       ' + n)
    if not apply:
        print('\nDry run: nothing was changed.')
        return 2 if (steps or moved or hero) else 0
    if not steps and not moved and not hero:
        return 0
    write_changes(steps, order, stories, moved, files, hero)
    rebuild()
    print('\nDone: the site files are updated. Run the tests, then commit and push to publish.')
    return 0


def write_changes(steps, order, stories, moved, files, hero=None):
    for sid, (a, b) in files:
        if a:
            os.makedirs(os.path.dirname(b), exist_ok=True)
            shutil.copy2(a, b)
    for sid, s in stories.items():
        s['sort_order'] = order[sid]
    for sid in set(moved) | {sid for _, sid, _, _ in steps}:
        save(os.path.join(OUT, 'stories', sid + '.json'), stories[sid])
    added = [sid for kind, sid, _, _ in steps if kind == 'add']
    if hero:
        ai_path = os.path.join(OUT, 'people', 'ai.json')
        ai = read(ai_path); ai['hero_video'] = hero[1]; save(ai_path, ai)
    if added:
        idx_path = os.path.join(OUT, 'stories', 'index.json')
        idx = read(idx_path)
        idx['files'] = sorted(set(idx['files']) | {sid + '.json' for sid in added})
        save(idx_path, idx)
        ai_path = os.path.join(OUT, 'people', 'ai.json')
        ai = read(ai_path)
        ai['stories'] = ai.get('stories', []) + [sid for sid in added if sid not in ai.get('stories', [])]
        save(ai_path, ai)


if __name__ == '__main__':
    sys.exit(main())
