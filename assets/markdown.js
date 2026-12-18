// Small Markdown -> HTML renderer (headings, hr, lists, indented code,
// bold/italic, inline code, links) -- the site vendors no Markdown
// library. Shared by view/cooperation.html (story_md, in the browser) and
// generate-archive.js (build-time pre-rendered text for crawlers), so
// both produce identical HTML from the same source. Patents/Observations
// keep their story text inline in the record JSON and pass
// { breaks:true } so a single newline stays a line break, the way those
// fields read when they were plain text.
(function(root){
  function escapeHtml(t){ return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  // HTML entities typed into the text (&nbsp;, &mdash;, &#8212;, &#x2014;)
  // are let back through after escaping; tags stay escaped. Not applied
  // inside `code` spans or indented code blocks, which show text as typed.
  function keepEntities(t){
    return t.replace(/&amp;(#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, '&$1;');
  }
  // ![alt](path) -> <img>. Only https URLs or plain relative paths are
  // allowed (no scheme, no leading slash, no ".."); a relative path is
  // prefixed with opts.imageBase (e.g. '../goals/'). Anything else stays
  // as typed. Set per renderMarkdown() call.
  let imageBase = '';
  function imgTag(alt, src){
    if(/^https:\/\//i.test(src)) return '<img src="' + src + '" alt="' + alt + '" loading="lazy">';
    if(/^[\w][\w ./%-]*$/.test(src) && src.indexOf('..') < 0) return '<img src="' + imageBase + src + '" alt="' + alt + '" loading="lazy">';
    return null;
  }
  function mdInline(t){
    return escapeHtml(t)
      .split(/(`[^`]+`)/)
      .map(part => /^`[^`]+`$/.test(part) ? part : keepEntities(part))
      .join('')
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => imgTag(alt, src) || m)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function renderMarkdown(src, opts){
    const breaks = !!(opts && opts.breaks);
    imageBase = (opts && opts.imageBase) || '';
    const out = [];
    let para = [], list = null, listTag = '', listStart = 1;
    const itemRe = /^\s*([-*+]|\d+\.)\s+(.*)$/;
    // Hard-wrapped lines rejoin with a space, except after a word-hyphen
    // ("thus-" + "non-discriminating" -> "thus-non-discriminating").
    const joinWrap = (a, b) => /\w-$/.test(a) ? a + b : a + ' ' + b;
    const flushPara = () => { if(para.length){ out.push('<p>' + (breaks ? para.map(mdInline).join('<br>') : mdInline(para.reduce(joinWrap))) + '</p>'); para = []; } };
    // An <ol> keeps the number its first item was written with (5. -> start="5").
    const flushList = () => { if(list){ out.push('<' + listTag + (listTag === 'ol' && listStart !== 1 ? ' start="' + listStart + '"' : '') + '>' + list.map(i => '<li>' + mdInline(i) + '</li>').join('') + '</' + listTag + '>'); list = null; } };
    // Blank lines between items of the same list don't end it.
    const nextIsSameListItem = i => {
      let j = i + 1;
      while(j < lines.length && !lines[j].trim()) j++;
      const m = j < lines.length && lines[j].match(itemRe);
      return !!m && (/\d/.test(m[1]) ? 'ol' : 'ul') === listTag;
    };
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    for(let i = 0; i < lines.length; i++){
      const line = lines[i];
      let m;
      if(!line.trim()){ flushPara(); if(!(list && nextIsSameListItem(i))) flushList(); continue; }
      if(list && /^\s+\S/.test(line)){ list[list.length - 1] = joinWrap(list[list.length - 1], line.trim()); continue; }
      if(!para.length && !list && /^( {4}|\t)/.test(line)){
        const code = [];
        while(i < lines.length && (/^( {4}|\t)/.test(lines[i]) || (!lines[i].trim() && i + 1 < lines.length && /^( {4}|\t)/.test(lines[i + 1])))){
          code.push(lines[i].replace(/^( {4}|\t)/, '')); i++;
        }
        i--;
        out.push('<pre><code>' + escapeHtml(code.join('\n')) + '</code></pre>');
        continue;
      }
      if((m = line.match(/^(#{1,6})\s+(.*)$/))){ flushPara(); flushList(); out.push('<h' + m[1].length + '>' + mdInline(m[2]) + '</h' + m[1].length + '>'); continue; }
      if(/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)){ flushPara(); flushList(); out.push('<hr>'); continue; }
      if((m = line.match(itemRe))){
        flushPara();
        const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
        if(list && listTag !== tag) flushList();
        if(!list){ list = []; listTag = tag; listStart = tag === 'ol' ? parseInt(m[1], 10) : 1; }
        list.push(m[2]);
        continue;
      }
      flushList();
      para.push(line.trim());
    }
    flushPara(); flushList();
    return out.join('\n');
  }

  const api = { renderMarkdown, escapeHtml };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ForebearsMarkdown = api;
})(typeof window !== 'undefined' ? window : this);
