#!/usr/bin/env python3
"""Tell Bing and the other IndexNow search engines which pages to read again.
Run after a publish is live. The key file beside this one is public by design:
it only proves that whoever sends the list also runs the site."""
import glob, json, os, re, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HOST = 'airecord.storyhold.net'

def message():
    keys = [os.path.basename(p)[:-4] for p in glob.glob(os.path.join(HERE, '*.txt')) if re.fullmatch(r'[0-9a-f]{32}\.txt', os.path.basename(p))]
    with open(os.path.join(HERE, 'sitemap.xml'), encoding='utf-8') as f:
        urls = re.findall(r'<loc>(.*?)</loc>', f.read())
    return {'host': HOST, 'key': keys[0], 'keyLocation': f'https://{HOST}/{keys[0]}.txt', 'urlList': urls}

if __name__ == '__main__':
    body = message()
    if '--show' in sys.argv:
        print(json.dumps(body, indent=2)); sys.exit()
    req = urllib.request.Request('https://api.indexnow.org/indexnow', json.dumps(body).encode(), {'Content-Type': 'application/json; charset=utf-8'})
    with urllib.request.urlopen(req, timeout=30) as r:
        print('IndexNow answered', r.status, 'for', len(body['urlList']), 'pages')   # 200 or 202: accepted
