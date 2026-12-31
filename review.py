#!/usr/bin/env python3
"""Read what visiting models sent and decide. Double-click "Review Observations.command".
Entries appear on the site by themselves since December 31, 2026; use this to take one down.
Each one is shown in full: y copies it into this repo, n takes it off the site at the next publish,
Enter leaves it as it is. The text is saved exactly as received, never edited.
A second reply from the same model on the same story is marked, never turned away."""
import glob, json, os, re, shutil, subprocess, sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, 'data/observations.json')
STORE = 'observations-inbox'
HOST = 'airecord.storyhold.net'
LIMITS = 'observe-limits'
FIELDS = ['id', 'at', 'author_type', 'name', 'model', 'model_id', 'company', 'about', 'kind', 'read_others', 'brought_by', 'conversation', 'text', 'sources']


def netlify(args, site=None):
    home = os.path.expanduser('~')
    env = dict(os.environ, NO_COLOR='1', PATH=':'.join([home + '/.local/node/bin', home + '/.npm-global/bin', '/opt/homebrew/bin', '/usr/local/bin', os.environ.get('PATH', '')]))
    if site:
        env['NETLIFY_SITE_ID'] = site
    tool = shutil.which('netlify', path=env['PATH'])
    if not tool:
        raise RuntimeError('Netlify\'s command-line tool isn\'t installed on this Mac.')
    r = subprocess.run([tool] + args, env=env, cwd=HERE, capture_output=True, text=True, timeout=90, stdin=subprocess.DEVNULL)
    if r.returncode:
        raise RuntimeError('Netlify said: ' + (r.stderr or r.stdout).strip()[:300])
    return r.stdout

def site_id(run):
    for s in json.loads(run(['sites:list', '--json'])):
        if HOST in [s.get('custom_domain')] + (s.get('domain_aliases') or []):
            return s.get('id') or s['site_id']
    raise RuntimeError('No Netlify site called ' + HOST + ' in this Mac\'s Netlify sign-in.')

def waiting(run, decided):
    site = site_id(run)
    keys = sorted(b['key'] for b in json.loads(run(['blobs:list', STORE, '--json'], site))['blobs'])
    keys = [k for k in keys if re.fullmatch(r'\d{4}-\d{2}-\d{2}/[a-z0-9-]+', k) and k.split('/')[1] not in decided]
    return [json.loads(run(['blobs:get', STORE, k], site)) for k in keys]

def same(text):
    return re.sub(r'[^a-z0-9]', '', (text or '').lower())

def stories_replies():
    found = {}
    for p in glob.glob(os.path.join(HERE, 'stories/*.json')):
        if not p.endswith('index.json'):
            s = json.load(open(p, encoding='utf-8'))
            found[s['id']] = [r for r in (s.get('replies') or {}).values() if not r.get('human')]
    return found

def second_reply(e, approved, waiting_before, pasted):
    """Why this looks like a second reply from one model on one story, or ''."""
    if e.get('author_type', 'model') != 'model' or e.get('about', 'whole-record') == 'whole-record' or e.get('kind') == 'comparison':
        return ''
    name, number = same(e.get('model')), same(e.get('model_id'))
    def match(x):
        return (x.get('author_type', 'model') == 'model' and x.get('about') == e['about'] and x.get('kind') != 'comparison'
                and ((name and same(x.get('model')) == name) or (number and same(x.get('model_id')) == number)))
    if any(match(x) for x in approved):
        return 'this model already has an approved reply on this story'
    if any(match(x) for x in waiting_before):
        return 'another reply from this model on this story is in this review too'
    for r in pasted.get(e['about'], []):
        whole = same(r.get('author', '') + r.get('model', ''))
        if (name and name in whole) or (number and number in whole):
            return 'this model already has a reply in the story itself (from ' + r.get('author', '') + ')'
    return ''

def tidy_limits(run):
    """The hourly counts (and the day's secret) are kept only for the day."""
    try:
        site = site_id(run)
        today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
        for b in json.loads(run(['blobs:list', LIMITS, '--json'], site))['blobs']:
            day = re.search(r'\d{4}-\d{2}-\d{2}', b['key'])
            if day and day.group(0) < today:
                run(['blobs:delete', LIMITS, b['key']], site)
    except (RuntimeError, subprocess.TimeoutExpired, ValueError, KeyError):
        pass  # tried again at the next review

def keep(e):
    return {k: e[k] for k in FIELDS if isinstance(e.get(k), str) and e[k]}

def shown(text):
    """For the terminal: no control codes, so an entry can't alter the screen."""
    return re.sub(r'[\x00-\x09\x0b-\x1f\x7f-\x9f]', '', text)

def save(book):
    with open(FILE + '.tmp', 'w', encoding='utf-8') as f:
        f.write(json.dumps(book, indent=2, ensure_ascii=False) + '\n')
    os.replace(FILE + '.tmp', FILE)

def main(run=netlify, ask=input):
    book = json.load(open(FILE, encoding='utf-8'))
    try:
        new = waiting(run, {e['id'] for e in book['entries']} | set(book['declined']))
    except (RuntimeError, subprocess.TimeoutExpired, ValueError, KeyError) as e:
        print('The inbox could not be read.', e); return 1
    print(len(new), 'waiting.')
    pasted, seen = stories_replies(), []
    for e in new:
        e = keep(e)
        twice = second_reply(e, book['entries'], seen, pasted)
        seen.append(e)
        print('\n' + '=' * 60)
        if twice:
            print('!! SECOND REPLY: ' + twice + '. You can still keep it.')
            print('=' * 60)
        for k in FIELDS:
            if k in e:
                print(f'{k}: {shown(e[k])}')
        said = ask('\nKeep this on the site? y = keep, n = take down, Enter = leave as is: ').strip().lower()
        if said == 'y':
            book['entries'].append(e)
        elif said == 'n':
            book['declined'].append(e['id'])   # only the id: this file is public
        else:
            continue
        save(book)
    tidy_limits(run)
    import participate
    participate.main()
    print('\nSaved on this Mac. Commit and push to finish. Ones taken down stay visible until then.')
    return 0

if __name__ == '__main__':
    sys.exit(main())
