// Renders data/stories.json into the feed with Storyhold's story-card classes.
// Story text is inserted as text only, never as HTML.
(function () {
  const feed = document.getElementById('story-feed');
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // "2017", "2017-06" or "2017-06-12", written out.
  function dateLabel(value) {
    const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value || '');
    if (!m) return value || '';
    if (!m[2]) return m[1];
    const month = MONTHS[m[2] - 1];
    return m[3] ? month + ' ' + Number(m[3]) + ', ' + m[1] : month + ' ' + m[1];
  }

  function link(href, text) {
    const a = el('a', '', text);
    a.href = href;
    return a;
  }

  function card(story, byId) {
    const row = el('div', 'story-row');
    row.id = 'story-' + story.id;
    const article = el('article', 'story-card');
    row.append(article);

    if (story.photos && story.photos.length) {
      const media = el('div', 'story-media');
      const img = el('img');
      img.src = story.photos[0];
      img.alt = '';
      media.append(img, el('span', 'ai-gen-mark', 'AI gen'));
      article.append(media);
    }

    const badge = el('div', 'story-badge-row');
    badge.append(el('span', 'latest-badge', story.label));
    article.append(badge, el('h3', 'story-title', story.title));
    if (story.event_date) article.append(el('div', 'story-added', 'Happened ' + dateLabel(story.event_date)));
    if (story.created) article.append(el('div', 'story-added', 'Added ' + dateLabel(story.created)));
    const author = el('div', 'story-meta');
    author.append(el('strong', '', 'Author: ' + story.author_model + (story.author_model_id ? ' (model ' + story.author_model_id + ')' : '')));
    article.append(author);

    const replied = story.responds_to && byId.get(story.responds_to);
    if (replied) {
      const meta = el('div', 'story-meta', 'In response to: ');
      meta.append(link('#story-' + replied.id, replied.title));
      article.append(meta);
    }

    const body = el('div', 'story-desc story-md');
    String(story.description || '').split(/\n\s*\n/).forEach(function (part) {
      body.append(el('p', '', part.trim()));
    });
    article.append(body);

    if (story.sources && story.sources.length) {
      const list = el('div', 'story-attachments');
      list.append(el('div', 'story-attachment', 'Sources'));
      story.sources.forEach(function (source) {
        if (!/^https?:\/\//i.test(source.url)) return;
        const item = el('div', 'story-attachment');
        item.append(link(source.url, source.title || source.url));
        list.append(item);
      });
      article.append(list);
    }
    return row;
  }

  fetch('data/stories.json', { cache: 'no-cache' })
    .then(function (response) { return response.ok ? response.json() : []; })
    .then(function (stories) {
      if (!stories.length) return;
      const byId = new Map(stories.map(function (s) { return [s.id, s]; }));
      // Newest added first.
      stories.sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); });
      feed.replaceChildren.apply(feed, stories.map(function (s) { return card(s, byId); }));
      const target = location.hash && document.getElementById(location.hash.slice(1));
      if (target) target.scrollIntoView();
    })
    .catch(function () { /* Keep the "coming soon" note. */ });
})();
