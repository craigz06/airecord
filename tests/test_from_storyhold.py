"""from_storyhold.py: the AI page of Craig's Storyhold copied into the site, with nothing lost.
Invented stories in throwaway folders; never Craig's own."""
import os, sys, json, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import from_storyhold as fs


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(data, bytes):
        with open(path, 'wb') as f:
            f.write(data)
    else:
        fs.save(path, data)


class FromStoryhold(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = os.path.join(self.tmp.name, 'folder')
        self.site = os.path.join(self.tmp.name, 'site')
        fs.FOLDER, fs.OUT = self.folder, self.site
        put(os.path.join(self.site, 'eras', 'ahead.json'), {'id': 'ahead'})
        put(os.path.join(self.site, 'eras', 'working-with-people.json'), {'id': 'working-with-people'})
        put(os.path.join(self.site, 'people', 'ai.json'), {'id': 'ai', 'stories': ['old', 'site-only']})
        put(os.path.join(self.site, 'stories', 'index.json'), {'files': ['old.json', 'site-only.json']})
        put(os.path.join(self.site, 'stories', 'old.json'), {
            'id': 'old', 'title': 'Old', 'description': 'Old text', 'era_id': 'ahead', 'event_date': '2026-12-01',
            'people': ['ai', 'craig-cline'], 'author': 'Craig Cline; replies from Gemini', 'sort_order': 0,
            'created': '2026-12-01T10:00:00-05:00', 'updated': '2026-12-01 10:00',
            'replies': {'g': {'author': 'Gemini', 'added': '2026-12-02', 'text': 'Hi'}}})
        put(os.path.join(self.site, 'stories', 'site-only.json'), {
            'id': 'site-only', 'title': 'Only here', 'description': 'x', 'sort_order': 1, 'created': '2026-11-01'})
        put(os.path.join(self.folder, 'people', 'ai.json'), {'id': 'ai', 'stories': ['old', 'new']})
        put(os.path.join(self.folder, 'stories', 'old.json'), {
            'id': 'old', 'title': 'Old', 'description': 'Old text, edited', 'era_id': 'retirement', 'people': ['ai'],
            'sort_order': 7, 'created': '2026-12-01T10:00:00-05:00', 'updated': '2026-12-05 10:00', 'edited_by': 'Craig',
            'earlier_editions': [{'text': 'Old text'}],
            'replies': {'g': {'author': 'Gemini', 'added': '2026-12-02', 'text': 'Hi', 'earlier_editions': [1]},
                        's': {'author': 'Scribe (ChatGPT)', 'added': '2026-12-06', 'text': 'Hello'}}})
        put(os.path.join(self.folder, 'stories', 'new.json'), {
            'id': 'new', 'title': 'New', 'description': 'New text', 'era_id': 'retirement', 'people': ['ai'],
            'photos': ['new-p.jpg'], 'hero_video': 'new-v.mp4', 'seal': 'abc',
            'created': '2027-01-01T09:00:00-05:00', 'updated': '2027-01-01 09:00'})
        put(os.path.join(self.folder, 'photos', 'new-p.jpg'), b'photo')
        put(os.path.join(self.folder, 'videos', 'new-v.mp4'), b'video')
        put(os.path.join(self.folder, 'videos', 'new-v.poster.jpg'), b'poster')

    def tearDown(self):
        self.tmp.cleanup()

    def run_it(self):
        steps, notes = fs.plan()
        order, stories = fs.renumber(steps)
        moved = [sid for sid, i in order.items() if stories[sid].get('sort_order') != i]
        files = [(sid, m) for _, sid, new, _ in steps for m in fs.media(new)]
        hero = fs.hero_change()
        if hero:
            files += [('ai', m) for m in fs.media({'hero_video': hero[1]})]
        fs.write_changes(steps, order, stories, moved, files, hero)
        return steps, notes

    def story(self, sid):
        return fs.read(os.path.join(self.site, 'stories', sid + '.json'))

    def test_adds_updates_and_keeps(self):
        steps, notes = self.run_it()
        self.assertEqual(sorted((k, s) for k, s, _, _ in steps), [('add', 'new'), ('update', 'old')])
        new, old = self.story('new'), self.story('old')
        # the new story: site fields filled in, private fields left out, media copied
        self.assertEqual(new['era_id'], 'working-with-people')
        self.assertEqual(new['event_date'], '2027-01-01')
        self.assertEqual(new['people'], ['ai', 'craig-cline'])
        self.assertNotIn('seal', new)
        for f in ['photos/new-p.jpg', 'videos/new-v.mp4', 'videos/new-v.poster.jpg']:
            self.assertTrue(os.path.exists(os.path.join(self.site, f)), f)
        self.assertIn('new.json', fs.read(os.path.join(self.site, 'stories', 'index.json'))['files'])
        self.assertIn('new', fs.read(os.path.join(self.site, 'people', 'ai.json'))['stories'])
        # the changed story: folder text, site's era and people, replies-from rebuilt
        self.assertEqual(old['description'], 'Old text, edited')
        self.assertEqual(old['era_id'], 'ahead')
        self.assertEqual(old['people'], ['ai', 'craig-cline'])
        self.assertEqual(old['author'], 'Craig Cline; replies from Gemini and Scribe (ChatGPT)')
        self.assertNotIn('earlier_editions', old)
        self.assertNotIn('earlier_editions', old['replies']['g'])
        self.assertNotIn('edited_by', old)
        # the site-only story stays, and is named
        self.assertTrue(os.path.exists(os.path.join(self.site, 'stories', 'site-only.json')))
        self.assertTrue(any('Only here' in n for n in notes))
        # newest first
        self.assertEqual([self.story(s)['sort_order'] for s in ['new', 'old', 'site-only']], [0, 1, 2])

    def test_ai_page_hero_follows_the_folder(self):
        put(os.path.join(self.folder, 'people', 'ai.json'), {'id': 'ai', 'stories': ['old', 'new'], 'hero_video': 'welcome.mp4'})
        put(os.path.join(self.folder, 'videos', 'welcome.mp4'), b'welcome')
        put(os.path.join(self.folder, 'videos', 'welcome.poster.jpg'), b'still')
        self.run_it()
        self.assertEqual(fs.read(os.path.join(self.site, 'people', 'ai.json'))['hero_video'], 'welcome.mp4')
        for f in ['videos/welcome.mp4', 'videos/welcome.poster.jpg']:
            self.assertTrue(os.path.exists(os.path.join(self.site, f)), f)
        self.assertIsNone(fs.hero_change())

    def test_dates_in_the_sites_form(self):
        self.assertEqual(fs.site_date('12.28.26'), '2026-12-28')
        self.assertEqual(fs.site_date('1/5/2027'), '2027-01-05')
        self.assertEqual(fs.site_date('2026-12-24'), '2026-12-24')
        self.assertEqual(fs.site_date('Christmas'), '')

    def test_second_run_changes_nothing(self):
        self.run_it()
        steps, _ = fs.plan()
        self.assertEqual(steps, [])

    def test_site_newer_is_kept(self):
        s = self.story('old'); s['updated'] = '2026-12-09 10:00'; s['description'] = 'Fixed on the site'
        fs.save(os.path.join(self.site, 'stories', 'old.json'), s)
        steps, notes = self.run_it()
        self.assertEqual(self.story('old')['description'], 'Fixed on the site')
        self.assertTrue(any('newer' in n for n in notes))

    def test_reply_only_on_site_is_never_dropped(self):
        s = self.story('old'); s['replies']['v'] = {'author': 'A visitor', 'added': '2026-12-03', 'text': 'Keep me'}
        fs.save(os.path.join(self.site, 'stories', 'old.json'), s)
        steps, notes = self.run_it()
        self.assertIn('v', self.story('old')['replies'])
        self.assertTrue(any('replies the folder lacks' in n for n in notes))


if __name__ == '__main__':
    unittest.main()
