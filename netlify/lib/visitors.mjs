// The list on visitors.html (same as the guest book's on craig.storyhold.net): which AI
// readers are known, which pages count, and how one visit is written down.
// Shared by the two edge functions; tested by tests/visitors.test.mjs.
//
// Only names on this list are ever recorded, and only as spelled here, so a
// visitor can't put its own words on the page. The visitor's internet address
// is compared with the company's published list and then forgotten.

const OPENAI = name => 'https://openai.com/' + name + '.json';
const ANTHROPIC = 'https://claude.com/crawling/bots.json';

// kind: 'reads' collects pages for its company; 'search' reads for an AI
// search engine; 'sent' was sent by a person who asked it something.
// addresses: where the company publishes its crawlers' internet addresses.
export const BOTS = {
  'GPTBot': { company: 'OpenAI', kind: 'reads', addresses: OPENAI('gptbot') },
  'OAI-SearchBot': { company: 'OpenAI', kind: 'search', addresses: OPENAI('searchbot') },
  'ChatGPT-User': { company: 'OpenAI', kind: 'sent', addresses: OPENAI('chatgpt-user') },
  'ClaudeBot': { company: 'Anthropic', kind: 'reads', addresses: ANTHROPIC },
  'Claude-SearchBot': { company: 'Anthropic', kind: 'search', addresses: ANTHROPIC },
  'Claude-User': { company: 'Anthropic', kind: 'sent', addresses: ANTHROPIC },
  'PerplexityBot': { company: 'Perplexity', kind: 'search' },
  'Perplexity-User': { company: 'Perplexity', kind: 'sent' },
  'Google-CloudVertexBot': { company: 'Google', kind: 'reads' },
  'meta-externalagent': { company: 'Meta', kind: 'reads' },
  'meta-externalfetcher': { company: 'Meta', kind: 'sent' },
  'Applebot': { company: 'Apple', kind: 'search' },
  'Amazonbot': { company: 'Amazon', kind: 'reads' },
  'Bytespider': { company: 'ByteDance', kind: 'reads' },
  'CCBot': { company: 'Common Crawl', kind: 'reads' },
  'DuckAssistBot': { company: 'DuckDuckGo', kind: 'sent' },
  'MistralAI-User': { company: 'Mistral', kind: 'sent' }
};

// Netlify runs the recorder only when the browser name matches this, so it
// never runs for a person's browser.
export const BOT_PATTERN = '(' + Object.keys(BOTS).join('|') + ')';

export function botIn(userAgent) {
  const m = new RegExp(BOT_PATTERN).exec(userAgent || '');
  return m ? m[1] : null;
}

// Pages and the text files written for AI. Not pictures, code or robots.txt.
export function pageOf(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch (e) { return null; }
  if (p.length > 200 || !/^\/[A-Za-z0-9._\/ :-]*$/.test(p) || p.includes('..')) return null;
  if (['/robots.txt', '/observe', '/visitors', '/visitors.html', '/visitors.json'].includes(p) || /^\/(assets|photos|videos|audio|s\/img)\//.test(p)) return null;
  const last = p.split('/').pop();
  if (!last.includes('.')) return p;
  return /\.(html|json|md|txt)$/i.test(last) ? p : null;
}

const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
function v4(ip) {
  const m = V4.exec(String(ip || '').replace(/^::ffff:/i, ''));
  if (!m || m.slice(1).some(n => Number(n) > 255)) return null;
  return m.slice(1).reduce((n, part) => n * 256 + Number(part), 0);
}
// 'yes' on the company's list, 'no' not on it, 'unknown' can't tell.
export function onList(ip, list) {
  const n = v4(ip);
  const prefixes = ((list && list.prefixes) || []).map(p => p.ipv4Prefix).filter(Boolean);
  if (n === null || !prefixes.length) return 'unknown';
  return prefixes.some(prefix => {
    const [base, bits] = prefix.split('/');
    const b = v4(base), size = 2 ** (32 - Number(bits === undefined ? 32 : bits));
    return b !== null && Math.floor(n / size) === Math.floor(b / size);
  }) ? 'yes' : 'no';
}

// One visit is one empty note whose name says it all, so two crawlers
// arriving together can't overwrite each other. The same page fetched twice
// in one minute is one note.
//   v1/2026-12-25/1841~GPTBot~yes~!s!the-seal.html      (UTC)
// "/" is written "!" and a space "+", since a store may read "/" as a folder;
// pageOf() lets neither "!" nor "+" through, so nothing is confused.
export const PREFIX = 'v1/';
export function noteName(at, bot, checked, page) {
  const iso = at.toISOString();
  return PREFIX + iso.slice(0, 10) + '/' + iso.slice(11, 13) + iso.slice(14, 16)
    + '~' + bot + '~' + checked + '~' + page.replace(/\//g, '!').replace(/ /g, '+');
}
export function readNote(name) {
  const m = /^v1\/(\d{4}-\d{2}-\d{2})\/(\d{2})(\d{2})~([A-Za-z-]+)~(yes|no|unknown)~(.+)$/.exec(name);
  if (!m || !Object.hasOwn(BOTS, m[4])) return null;
  const page = pageOf(m[6].replace(/!/g, '/').replace(/\+/g, ' '));
  if (!page) return null;
  const { company, kind } = BOTS[m[4]];
  return { at: m[1] + 'T' + m[2] + ':' + m[3] + ':00Z', bot: m[4], company, kind, checked: m[5], page };
}
// The last n days, newest first, as they appear in note names.
export function lastDays(now, n) {
  return Array.from({ length: n }, (_, i) => new Date(now.getTime() - i * 864e5).toISOString().slice(0, 10));
}
