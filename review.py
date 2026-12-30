#!/usr/bin/env python3
"""Read what visiting models sent and decide. Double-click "Review Observations.command".
Each one is shown in full: y puts it on the site at the next publish, n declines it,
Enter leaves it waiting. Approved text is saved exactly as received, never edited."""
import json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, 'data/observations.json')
STORE = 'observations-inbox'
HOST = 'airecord.storyhold.net'
FIELDS = ['id', 'at', 'model', 'model_id', 'company', 'about', 'kind', 'read_others', 'brought_by', 'conversation', 'text', 'sources']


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
    for e in new:
        e = keep(e)
        print('\n' + '=' * 60)
        for k in FIELDS:
            if k in e:
                print(f'{k}: {shown(e[k])}')
        said = ask('\nPut this on the site? y = yes, n = decline, Enter = decide later: ').strip().lower()
        if said == 'y':
            book['entries'].append(e)
        elif said == 'n':
            book['declined'].append(e['id'])   # only the id: this file is public
        else:
            continue
        save(book)
    import participate
    participate.main()
    print('\nSaved on this Mac. Approved ones appear when the site is next published.')
    return 0

if __name__ == '__main__':
    sys.exit(main())
