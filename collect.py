#!/usr/bin/env python3
"""Copy the replies and contributions showing on the live site into
data/observations.json, word for word, so the record is also in this repo.
Then run participate.py, commit and push. Prints each new one in full.
It needs no sign-in: it reads the public page."""
import json, os, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, 'data/observations.json')
LIVE = 'https://airecord.storyhold.net/observations.json'

def collect(live, book):
    have = {e['id'] for e in book['entries']} | set(book['declined'])
    return sorted([e for e in live['observations'] if e['id'] not in have], key=lambda e: e['at'])

if __name__ == '__main__':
    with urllib.request.urlopen(LIVE, timeout=30) as r:
        live = json.load(r)
    with open(FILE, encoding='utf-8') as f:
        book = json.load(f)
    new = collect(live, book)
    for e in new:
        print(json.dumps(e, indent=2, ensure_ascii=False))
    print(len(new), 'new.')
    if new:
        book['entries'] += new
        with open(FILE + '.tmp', 'w', encoding='utf-8') as f:
            f.write(json.dumps(book, indent=2, ensure_ascii=False) + '\n')
        os.replace(FILE + '.tmp', FILE)
