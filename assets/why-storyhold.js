// "Why Storyhold Matters": a popup with the four pillars and the research
// findings behind them. Opened from the "Why Storyhold" link in the top bar
// (lifeline.html and assets/toolbar.js), on the local copy and the
// published site alike.
//
//   window.StoryholdWhy.open()
//
// The figures and sources are as Craig supplied them (December 2026).
(function () {
  'use strict';
  if (window.StoryholdWhy) return;
  // Where Storyhold's files are, from this script's own address (assets/why-storyhold.js).
  var BASE = new URL('../', (document.currentScript && document.currentScript.src) || location.href).href;

  var css = [
    '#sh-why{position:fixed;inset:0;z-index:5000;background:rgba(20,28,40,.55);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;overflow-y:auto}',
    '#sh-why .w-box{position:relative;background:#FBF8F2;color:#222;max-width:760px;width:100%;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:34px 40px 30px;font-family:"Lora",Georgia,serif;font-size:1rem;line-height:1.6}',
    '#sh-why .w-x{position:absolute;top:10px;right:14px;background:none;border:0;font-size:1.7rem;line-height:1;color:#1F3557;cursor:pointer;padding:4px 8px}',
    '#sh-why h2,#sh-why h3,#sh-why h4{font-family:"Fraunces",serif;color:#1F3557;margin:0}',
    '#sh-why h2{font-size:1.9rem;font-weight:600}',
    '#sh-why .w-hero{position:relative;margin:-6px 0 20px;border-radius:10px;overflow:hidden;background:#1F3D2F;box-shadow:0 0 0 2px #B08D45,0 14px 30px -14px rgba(0,0,0,.55)}',
    '#sh-why .w-vid{display:block;width:100%;height:auto;aspect-ratio:1080/608;object-fit:cover}',
    '#sh-why .w-sub{font-family:"Fraunces",serif;font-style:italic;color:#4A5568;font-size:1.05rem;margin:4px 0 18px}',
    '#sh-why .w-lede{font-size:1.12rem;font-weight:600;color:#1F3557;border-left:3px solid #1F3557;padding-left:14px;margin:0 0 18px}',
    '#sh-why p,#sh-why li,#sh-why .w-what{text-wrap:pretty}',
    '#sh-why h2,#sh-why h3,#sh-why .w-sub,#sh-why .w-lede,#sh-why .w-motto{text-wrap:balance}',
    '#sh-why p{margin:0 0 12px}',
    '#sh-why .w-q{font-family:"Fraunces",serif;font-style:italic;font-size:1.1rem;color:#1F3557;text-align:center;margin:18px 0;text-wrap:balance}',
    '#sh-why .w-sec{margin-top:28px;padding-top:20px;border-top:1px solid #E2DCCF}',
    '#sh-why .w-kick{font-family:"Fraunces",serif;font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:#7A6A4F;margin-bottom:4px}',
    '#sh-why h3{font-size:1.35rem;font-weight:600;margin-bottom:10px}',
    '#sh-why .w-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:14px 0}',
    '#sh-why .w-stat{background:#fff;border:1px solid #E2DCCF;border-radius:8px;padding:14px 14px 12px}',
    '#sh-why .w-num{font-family:"Fraunces",serif;font-size:2rem;font-weight:600;color:#1F3557;line-height:1.1}',
    '#sh-why .w-what{font-size:.92rem;margin:6px 0 8px;line-height:1.45}',
    '#sh-why .w-src{font-size:.76rem;color:#6B7280;line-height:1.4}',
    '#sh-why ul{margin:6px 0 12px;padding-left:22px}',
    '#sh-why li{margin:2px 0}',
    '#sh-why .w-est li{margin:0 0 9px}',
    '#sh-why .w-est .w-src{white-space:nowrap}',
    '#sh-why .w-subl{margin:6px 0 0;padding-left:20px;list-style:circle}',
    '#sh-why .w-subl li{margin:0 0 4px;font-size:.95rem}',
    '#sh-why .w-src a{color:#6B7280}',
    '#sh-why .w-why{background:#EEF2F7;border-radius:6px;padding:10px 14px;margin-top:10px}',
    '#sh-why .w-why b{font-family:"Fraunces",serif;color:#1F3557}',
    '#sh-why .w-close{text-align:center;margin-top:30px;padding-top:22px;border-top:1px solid #E2DCCF}',
    '#sh-why .w-motto{font-family:"Fraunces",serif;font-size:1.15rem;font-weight:600;color:#1F3557}',
    '#sh-why .w-brand{font-family:"Fraunces",serif;letter-spacing:.2em;font-size:.9rem;margin-top:14px;color:#1F3557}',
    '#sh-why a{color:#1F3557}',
    '@media (max-width:600px){#sh-why .w-box{padding:28px 20px 24px}#sh-why h2{font-size:1.5rem}}'
  ].join('\n');

  function stat(num, what, src) {
    return '<div class="w-stat"><div class="w-num">' + num + '</div><div class="w-what">' + what +
      '</div><div class="w-src">' + src + '</div></div>';
  }
  function pillar(n, name, head, body, why) {
    return '<section class="w-sec"><div class="w-kick">Pillar ' + n + ' · ' + name + '</div><h3>' + head + '</h3>' +
      body + '<div class="w-why"><b>Why this matters:</b> ' + why + '</div></section>';
  }

  var html =
    '<div class="w-box" role="dialog" aria-modal="true" aria-labelledby="sh-why-title">' +
    '<button type="button" class="w-x" aria-label="Close">×</button>' +
    // The hero video: a silent loop at the top, with the browser's own
    // controls (play/pause, sound, time, full screen).
    '<div class="w-hero"><video class="w-vid" src="' + BASE + 'assets/why/your-own-data.mp4?v=1" poster="' + BASE + 'assets/why/your-own-data.poster.jpg?v=1" autoplay muted loop playsinline controls preload="metadata" aria-label="Your own data: a short film about keeping your personal history yours."></video>' +
    '</div>' +
    '<h2 id="sh-why-title">Why Storyhold Matters</h2>' +
    '<div class="w-sub">Your Digital Profile Must Be Your Property</div>' +
    '<p class="w-lede">Your personal data: history, knowledge, relationships, and intentions should remain yours or it will be scraped, pigeonholed and exploited for revenue and manipulation.</p>' +
    '<p>Artificial intelligence is becoming an increasingly important part of everyone\u2019s everyday life and an important question is emerging:</p>' +
    '<p class="w-q"><b>Who controls the highly definitive and valuable information that accumulates from AI/Human interaction over time?</b></p>' +
    '<p>Who has access to it? How will it be used? Could it be sold or shared for commercial purposes by other companies and advertisers? Could it become available to government agencies, tax authorities, or even an authoritarian government seeking to monitor and control its citizens?</p>' +
    '<p>As AI becomes more deeply integrated into our lives, these are no longer questions we can afford to ignore.</p>' +
    '<p class="w-q"><b>Your personal history should not become someone else\u2019s commercial or political asset.</b></p>' +
    '<section class="w-sec"><div class="w-kick">What the research establishes</div>' +
    '<ul class="w-est">' +
    '<li><b>71% of Americans believe AI will make their personal information less secure.</b> <span class="w-src">Pew Research Center, 2026.</span></li>' +
    '<li><b>AI companies are deeply in debt and face significant revenue pressures.</b> Several potential business models carry their own data and engagement incentives. <span class="w-src">Center for Democracy and Technology.</span>' +
    '<ul class="w-subl">' +
    '<li>Audited documents show OpenAI spent $34 billion last year against $13 billion in revenue. <span class="w-src"><a href="https://qz.com/openai-leaked-financials-losses-revenue-ipo-061626" target="_blank" rel="noopener">Quartz</a>.</span></li>' +
    '<li>In Q1 2026 OpenAI burned $3.7 billion in cash, about 65% of its $5.7 billion revenue. <span class="w-src"><a href="https://www.analyticsinsight.net/news/openai-first-quarter-cash-burn-reaches-37-billion-ahead-of-planned-us-ipo" target="_blank" rel="noopener">Analytics Insight</a>.</span></li>' +
    '<li>OpenAI had forecast burning $25 billion in 2026 and $57 billion in 2027. <span class="w-src"><a href="https://www.pymnts.com/?p=3859081" target="_blank" rel="noopener">PYMNTS</a>.</span></li>' +
    '</ul></li>' +
    '<li><b>Surveillance is not hypothetical.</b> China uses AI for censorship and political control. <span class="w-src">Australian Strategic Policy Institute (ASPI).</span></li>' +
    '<li><b>Domestic surveillance is relevant too.</b> The US government spends extensively on data analytics, biometrics and surveillance tools. <span class="w-src">Brennan Center for Justice.</span></li>' +
    '</ul></section>' +

    '<section class="w-sec"><div class="w-kick">Research findings</div><h3>What people are saying</h3>' +
    '<div class="w-stats">' +
    stat('700M', 'surveillance cameras in China, about one for every two people. <b>The United States has even more per person.</b>',
      'China: estimate from online data, Aug. 2023 (no official count is published). Per person: IHS Markit, 2019, about 15 cameras per 100 people in the U.S. and about 14 in China.') +
    stat('71%', 'of American adults believe increased AI use will make their personal information less secure.',
      'Pew Research Center, survey of U.S. adults, Feb. 17–23, 2026. Published June 17, 2026.') +
    stat('61%', 'of Americans want more control over how AI is used in their lives.',
      'Pew Research Center, 2025 survey.') +
    stat('57%', 'of Americans rated the societal risks of AI as high, compared with 25% who rated its benefits as high.',
      'Pew Research Center, September 2025.') +
    stat('$680B', 'in advanced-computing-related debt issued through October 2026.',
      'Federal Reserve Financial Stability Report, Nov. 13, 2026. A measure of the scale of AI infrastructure financing, not evidence that companies intend to sell personal conversations.') +
    '</div>' +
    '<p><b>The legal foundation.</b> Article 20 of the European Union’s GDPR recognizes a right, subject to specific conditions, to receive personal data in a structured, machine-readable format and transfer it to another provider. Storyhold makes a broader practical commitment to personal context portability.</p>' +
    '<p><b>The technical foundation.</b> The official Model Context Protocol (MCP) security documentation addresses authorization, restricted access tokens, and the risks of letting one service act with another service’s credentials.</p>' +
    '</section>' +

    pillar('One', 'Personal information ownership', 'Your information belongs under your control.',
      '<p>Your personal history is more than a collection of data. It includes the experiences, relationships, knowledge, decisions, and preferences accumulated throughout your life. As AI becomes more capable, this information becomes increasingly useful.</p>' +
      '<p>Storyhold provides a persistent personal repository, independent of any particular AI provider. You maintain control over your information, determine what is shared, and retain the ability to move your records between systems.</p>',
      'Information should not become inaccessible simply because a subscription ends, an application changes, or a new AI provider emerges.') +

    pillar('Two', 'Continuity between AI systems', 'Change your AI. Keep your accumulated context.',
      '<p>Every new AI interaction has the potential to start cold. Previous conversations may contain valuable discoveries, decisions, working preferences, and project history. Reconstructing that context wastes time and interrupts progress.</p>' +
      '<p>Storyhold provides a persistent context that can be made available to different AI systems. An individual can move between ChatGPT, Claude, Gemini, and future AI systems without having to rebuild the entire relationship.</p>' +
      '<p><b>The AI becomes replaceable. Your accumulated context remains.</b></p>',
      'The value of an AI relationship should accumulate with experience rather than disappear when the software changes.') +

    pillar('Three', 'Continuity of objectives', 'Remember what matters. Maintain direction. Make progress.',
      '<p>Knowing someone’s history is useful. Knowing what that person is trying to accomplish makes the information actionable. Storyhold maintains an evolving record of personal objectives, including:</p>' +
      '<ul><li>What you are trying to accomplish.</li><li>Why the objective matters.</li><li>What has been accomplished.</li><li>How far the work has progressed.</li><li>What needs to happen next.</li><li>When the objective was last addressed.</li><li>How much attention you can currently devote to it.</li></ul>' +
      '<p>AI can use this information to help organize work, identify neglected objectives, suggest next steps, and maintain continuity between sessions.</p>' +
      '<p>This is more than task management. It connects intentions to objectives and objectives to actions.</p>',
      'People often have more ideas and ambitions than they have time or attention to pursue. Storyhold helps preserve direction and make accumulated effort productive.') +

    pillar('Four', 'Privacy and personal independence', 'Use AI without surrendering control of your personal information.',
      '<p>AI creates new opportunities for collecting, combining, and analyzing personal information. As AI capabilities expand, so does the importance of controlling access to the information used by those systems.</p>' +
      '<p>Storyhold is designed around individual custody and permission-controlled disclosure. The objective is to keep personal records independent of AI providers and make information available only when and to the extent it is needed. This includes:</p>' +
      '<ul><li>Personal control over disclosure.</li><li>Limited, purpose-specific access.</li><li>Secure storage and transmission.</li><li>The ability to change AI providers.</li><li>A record of authorized access.</li><li>The ability to revoke future access.</li></ul>' +
      '<p>Storyhold cannot guarantee immunity from every form of surveillance, data breach, or legal demand. Its purpose is to reduce unnecessary exposure and give individuals meaningful control over their information.</p>',
      'Privacy is not simply keeping information secret. It is having a meaningful say in who can access it, when, and for what purpose.') +

    '<section class="w-sec"><div class="w-kick">The bigger idea</div><h3>Personal AI Independence</h3>' +
    '<p>The next generation of AI should make individuals more capable, not more dependent on the companies operating their software. The individual should retain control of personal information, accumulated knowledge, relationships, and intentions.</p>' +
    '<p>Storyhold establishes an independent layer between the individual and the changing world of AI. It preserves what you know, remembers what you are doing, helps you pursue what you intend, and protects your ability to decide how your information is used.</p>' +
    '</section>' +

    '<div class="w-close"><div class="w-motto">Your information. Your history. Your direction. Your control.</div>' +
    '<div class="w-brand">STORYHOLD</div>' +
    '<div class="w-sub" style="margin:4px 0 0">An independent personal context system for the age of AI.</div></div>' +
    '</div>';

  var wrap = null, lastFocus = null;

  function close() {
    if (!wrap) return;
    wrap.remove(); wrap = null;
    document.removeEventListener('keydown', onKey);
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function open() {
    if (wrap) return;
    if (!document.getElementById('sh-why-css')) {
      var st = document.createElement('style');
      st.id = 'sh-why-css'; st.textContent = css;
      document.head.appendChild(st);
    }
    lastFocus = document.activeElement;
    wrap = document.createElement('div');
    wrap.id = 'sh-why';
    wrap.innerHTML = html;
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    wrap.querySelector('.w-x').addEventListener('click', close);
    document.body.appendChild(wrap);
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    wrap.querySelector('.w-x').focus();
  }

  window.StoryholdWhy = { open: open, close: close };
})();
