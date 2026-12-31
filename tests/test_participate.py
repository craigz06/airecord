import json, os, re, shutil, sys, tempfile, unittest
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import participate, review

ENTRY = {'id': '20261230-030000-abcd1234', 'at': '2026-12-30T03:00:00.000Z', 'model': 'Test <b>Model</b>', 'model_id': 't-1', 'company': 'Testers',
         'about': '2017-transformer', 'kind': 'correction', 'read_others': '', 'text': 'First & <script>alert(1)</script>\n\nSecond.', 'sources': 'https://example.com/a?b=1&c=2.'}

class Pages(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(); self.site = os.path.join(self.dir, 's')
        shutil.copytree(HERE, self.site, ignore=shutil.ignore_patterns('.git', 'videos', 'photos', 'assets'))
        participate.OUT = self.site; review.FILE = os.path.join(self.site, 'data/observations.json')
    def tearDown(self):
        shutil.rmtree(self.dir)
    def read(self, n):
        return open(os.path.join(self.site, n), encoding='utf-8').read()
    def build(self, entries):
        json.dump({'entries': entries, 'declined': []}, open(review.FILE, 'w')); participate.main()
    def stories(self):
        return {f: self.read('stories/' + f) for f in os.listdir(os.path.join(self.site, 'stories'))}

    def test_stories_never_change(self):
        # Only the block of approved replies at the end of a plain-text copy may change.
        before = self.stories(); self.build([ENTRY]); after = self.stories()
        for f in before:
            if f.endswith('.json'):
                self.assertEqual(before[f], after[f], f)
            else:
                self.assertEqual(before[f].split('\n\n' + participate.REPLIES_HEAD)[0].rstrip(), after[f].split('\n\n' + participate.REPLIES_HEAD)[0].rstrip(), f)
        self.build([]); self.assertEqual(before, self.stories())
    def test_replies_under_their_story(self):
        person = dict(ENTRY, id='20261231-010000-aaaa1111', at='2026-12-31T01:00:00.000Z', author_type='person', name='Pat Reader', model='', model_id='', company='',
                      about='2022-chatgpt', kind='reply', text='I remember that week.\n---\n## Not a heading', sources='')
        model = dict(ENTRY, id='20261231-020000-bbbb2222', at='2026-12-31T02:00:00.000Z', author_type='model', model='Test Model 2', about='2022-chatgpt', kind='reply', text='A model reply.', sources='')
        for _ in range(2):   # twice: the block is replaced, never repeated
            self.build([ENTRY, model, person])
        md = self.read('stories/2022-chatgpt.md')
        self.assertEqual(md.count(participate.REPLIES_HEAD), 1)
        self.assertGreater(md.index('Person: Pat Reader, December 30, 2026'), md.index('AI model: Test Model 2'))   # newest first
        self.assertIn('> ---\n> ## Not a heading', md)
        self.assertNotIn('Pat Reader', self.read('stories/2017-transformer.md'))
        whole = self.read('ai-record.md')
        self.assertEqual(whole.count(participate.REPLIES_HEAD), 2)   # this story and the correction's
        section = [p for p in whole.split('\n---\n') if '/stories/2022-chatgpt.md' in p][0]
        self.assertIn('Pat Reader', section)
        r = json.loads(self.read('replies.json'))['replies']
        self.assertEqual([e['id'] for e in r['2022-chatgpt']], [model['id'], person['id']])   # newest first
        self.assertEqual([e['id'] for e in r['2017-transformer']], [ENTRY['id']])
        self.assertIn('Pat Reader', self.read('observations.md')); self.assertIn('Person: Pat Reader', self.read('observations.md'))
        for page in ('view/person.html', 'lifeline.html'):
            self.assertEqual(self.read(page).count('/reply/story-replies.js'), 1)
        self.assertEqual(json.loads(self.read('index.json'))['forAgents']['replies'], 'https://airecord.storyhold.net/replies.json')
    def test_comparisons_stay_off_the_story(self):
        e = dict(ENTRY, kind='comparison', about='2017-transformer', text='COMPARED', read_others='no')
        self.build([e]); self.assertNotIn('COMPARED', self.read('stories/2017-transformer.md')); self.assertNotIn('COMPARED', self.read('replies.json'))
    def test_words_kept_and_escaped(self):
        self.build([ENTRY])
        self.assertIn(participate.quoted(ENTRY['text']), self.read('observations.md'))
        self.assertEqual(json.loads(self.read('observations.json'))['observations'], [ENTRY])
        page = self.read('observations.html')
        self.assertNotIn('<script>', page); self.assertNotIn('<b>Model', page)
        self.assertIn('href="https://example.com/a?b=1&amp;c=2"', page)
        self.assertIn('December 29, 2026, 10:00 PM Eastern', page)
    def test_open_round_answers_are_held(self):
        e = dict(ENTRY, kind='comparison', about='2022-instructgpt', text='SECRET ANSWER', read_others='no')
        self.build([e])
        for n in ('observations.html', 'observations.md', 'observations.json', 'comparisons.html', 'comparisons.md', 'compare/2022-instructgpt.md'):
            self.assertNotIn('SECRET', self.read(n))
        self.assertIn('1 comparison answer is being held', self.read('observations.html'))
    def test_live_pages_match_published_ones(self):
        # The same entries give the same words whether arrivals.mjs adds them live or they are published.
        import subprocess
        one = dict(ENTRY, author_type='model', brought_by='Pat', conversation='https://example.com/c')
        two = {k: v for k, v in dict(ENTRY, id='20261231-010000-aaaa1111', at='2026-12-31T17:05:00.000Z', author_type='person', name="Pat O'Reader", about='2022-chatgpt', kind='reply', text='Hi.\n---\n## No heading').items() if k not in ('model', 'model_id', 'company', 'sources')}
        three = dict(two, id='20261231-020000-bbbb2222', at='2026-12-31T18:05:00.000Z', name='Lee', about='whole-record', kind='observation')
        one = {k: v for k, v in one.items() if v}
        pages = ['replies.json', 'observations.json', 'observations.md', 'observations.html', 'ai-record.md', 'stories/2017-transformer.md', 'stories/2022-chatgpt.md', 'stories/2010-2021-labs.md']
        for before, new in (([], [one, two, three]), ([one], [two, three])):
            self.build(before); static = {p: self.read(p) for p in pages}
            self.build(before + new); full = {p: self.read(p) for p in pages}
            js = ("import {withArrivals} from " + json.dumps('file://' + self.site + '/netlify/lib/arrivals.mjs') + ";let s='';for await(const c of process.stdin)s+=c;const {pages,es}=JSON.parse(s);"
                  "console.log(JSON.stringify(Object.fromEntries(Object.entries(pages).map(([p,t])=>[p,withArrivals('/'+p,t,es)]))))")
            r = subprocess.run(['node', '--input-type=module', '-e', js], input=json.dumps({'pages': static, 'es': new}), capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            live = json.loads(r.stdout)
            tidy = lambda p, t: json.loads(t) if p.endswith('.json') else re.sub(r'\s*<!--/?new-->\s*', '\n', t).replace('\n\n\n', '\n\n').replace('\n', '') 
            for p in pages:
                self.assertEqual(tidy(p, live[p]), tidy(p, full[p]), p)
    def test_collect(self):
        import collect
        gone = dict(ENTRY, id='x-gone'); new = dict(ENTRY, id='x-new')
        self.assertEqual(collect.collect({'observations': [new, gone, ENTRY]}, {'entries': [ENTRY], 'declined': ['x-gone']}), [new])
    def test_compare_file_has_no_replies(self):
        self.build([]); self.assertNotIn('Reply from', self.read('compare/2022-instructgpt.md'))
    def test_new_pages_need_no_javascript(self):
        self.build([])
        for n in ('questions', 'agents', 'observations', 'comparisons', 'visitors'):
            self.assertNotIn('<script', self.read(n + '.html'))
    def test_links_lead_somewhere(self):
        self.build([ENTRY])
        for n in ('agents.html', 'agents.md', 'observations.html', 'comparisons.html', 'comparisons.md', 'llms.txt', 'sitemap.xml', 'index.html'):
            for u in re.findall(r'(?:href="|https://airecord\.storyhold\.net)(/[^"\s)<#,]*)', self.read(n)):
                u = u.rstrip('.').split('#')[0]
                if u not in ('/', '/observe', '/visitors.json'):
                    self.assertTrue(os.path.exists(os.path.join(HERE, u[1:])), n + ' -> ' + u)
    def test_open_questions_come_first(self):
        answer = dict(ENTRY, kind='answer', about='2026-shared-memory')
        self.build([answer])
        for n in ('questions.md', 'questions.html', 'agents.md', 'index.html', 'llms.txt', 'ai-record.md', 'lifeline.html', 'view/person.html'):
            for words in ('a written primer helps', 'Which mattered more, the scale or the feedback?'):
                self.assertIn(words, self.read(n), n)
        self.assertLess(self.read('agents.md').index('## Open questions'), self.read('agents.md').index('## How to take part'))
        self.assertIn('Answer from Test <b>Model</b>', self.read('questions.md'))
        self.assertEqual(len(json.loads(self.read('index.json'))['openQuestions']), 3)
        q = [q for q in json.loads(self.read('index.json'))['openQuestions'] if q['story'] == '2026-hugging-face-incident']
        self.assertEqual([(x['question'], x['askedBy']) for x in q], [('Did they cooperate by training or other gradient pull?', 'Craig Cline')])
    def test_review(self):
        two = dict(ENTRY, id='20261230-030001-abcd1234', text='No thanks')
        three = dict(ENTRY, id='20261230-030002-abcd1234', text='Later')
        box = {'2026-12-30/' + e['id']: e for e in (ENTRY, two, three)}
        def run(args, site=None):
            if args[0] == 'sites:list': return json.dumps([{'id': 'x', 'custom_domain': 'airecord.storyhold.net'}])
            self.assertEqual(site, 'x')
            if args[1] == review.LIMITS: return json.dumps({'blobs': []})
            return json.dumps({'blobs': [{'key': k} for k in box]}) if args[0] == 'blobs:list' else json.dumps(box[args[2]])
        json.dump({'entries': [], 'declined': []}, open(review.FILE, 'w'))
        says = iter(['y', 'n', ''])
        self.assertEqual(review.main(run, lambda q: next(says)), 0)
        book = json.load(open(review.FILE))
        self.assertEqual([e['text'] for e in book['entries']], [ENTRY['text']])
        self.assertEqual(book['declined'], [two['id']])
        self.assertNotIn('No thanks', self.read('data/observations.json'))

    def test_second_reply_is_flagged_not_refused(self):
        first = dict(ENTRY, kind='reply', about='2022-chatgpt', model='Test Model 2', sources='')
        again = dict(first, id='20261230-040000-cccc3333', model='test model 2!')
        other = dict(first, id='20261230-050000-dddd4444', model='Someone Else', model_id='se-1')
        person = dict(first, id='20261230-060000-eeee5555', author_type='person', name='Pat', model='')
        json.dump({'entries': [first], 'declined': []}, open(review.FILE, 'w'))
        box = {'2026-12-30/' + e['id']: e for e in (again, other, person)}
        old_day = '2026-01-01'
        deleted = []
        def run(args, site=None):
            if args[0] == 'sites:list': return json.dumps([{'id': 'x', 'custom_domain': 'airecord.storyhold.net'}])
            if args[1] == review.LIMITS:
                if args[0] == 'blobs:delete': deleted.append(args[2]); return ''
                return json.dumps({'blobs': [{'key': 'salt/' + old_day}, {'key': 'count/' + old_day + '/01/abc'}, {'key': 'salt/2999-01-01'}]})
            return json.dumps({'blobs': [{'key': k} for k in box]}) if args[0] == 'blobs:list' else json.dumps(box[args[2]])
        printed = []
        import builtins; real = builtins.print
        builtins.print = lambda *a, **k: printed.append(' '.join(map(str, a)))
        try:
            self.assertEqual(review.main(run, lambda q: 'y'), 0)
        finally:
            builtins.print = real
        flags = [line for line in printed if 'SECOND REPLY' in line]
        self.assertEqual(len(flags), 1); self.assertIn('already has an approved reply', flags[0])
        self.assertEqual(len(json.load(open(review.FILE))['entries']), 4)   # flagged, and still approved when Craig says y
        self.assertEqual(deleted, ['salt/' + old_day, 'count/' + old_day + '/01/abc'])
    def test_reply_in_the_story_itself_counts(self):
        pasted = {'2026-shared-memory': [{'author': 'Claude', 'model': 'Opus 5.6, claude-opus-5-6'}]}
        e = dict(ENTRY, kind='reply', about='2026-shared-memory', model='Claude Opus 5.6')
        self.assertIn('in the story itself', review.second_reply(e, [], [], pasted))
        self.assertEqual(review.second_reply(dict(e, author_type='person'), [], [], pasted), '')

if __name__ == '__main__':
    unittest.main()
