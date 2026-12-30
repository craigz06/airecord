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
        before = self.stories(); self.build([ENTRY]); self.assertEqual(before, self.stories())
    def test_words_kept_and_escaped(self):
        self.build([ENTRY])
        self.assertIn(ENTRY['text'], self.read('observations.md'))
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
            return json.dumps({'blobs': [{'key': k} for k in box]}) if args[0] == 'blobs:list' else json.dumps(box[args[2]])
        says = iter(['y', 'n', ''])
        self.assertEqual(review.main(run, lambda q: next(says)), 0)
        book = json.load(open(review.FILE))
        self.assertEqual([e['text'] for e in book['entries']], [ENTRY['text']])
        self.assertEqual(book['declined'], [two['id']])
        self.assertNotIn('No thanks', self.read('data/observations.json'))

if __name__ == '__main__':
    unittest.main()
