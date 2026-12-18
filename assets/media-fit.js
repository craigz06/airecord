// Portrait videos show whole, in their own tall shape. A story's video box
// is wide (16:10 on lifeline.html, 16:9 elsewhere) and crops whatever is
// in it to fill. When a video turns out to be taller than it is wide (a
// phone video), its box takes the video's own shape instead, capped at 80%
// of the window's height and centred, and the whole frame shows.
//
// Detected from the video itself, as soon as the browser reads its size
// (preload="metadata" does that without downloading the video), so nothing
// needs marking in the records. YouTube Shorts links get the same tall box
// (assets/youtube-hero.js). Loaded by lifeline.html and assets/toolbar.js.
(function () {
  'use strict';
  if (window.StoryholdMediaFit) return;

  // The video boxes this applies to; other videos (page heroes, the folder
  // how-to on the welcome screen) keep their own layout.
  var BOXES = '.story-media, .aom-media, .hero-video, .record-video';

  var css = document.createElement('style');
  css.textContent = [
    // The box takes the media's shape: as wide as fits, no taller than 80vh.
    '.portrait-media{aspect-ratio:var(--media-ar, 9 / 16) !important;height:auto !important;',
    'width:min(100%, calc(80vh * var(--media-ar-num, 0.5625))) !important;max-height:80vh;',
    'margin-left:auto !important;margin-right:auto !important;background:#000 !important}',
    '.portrait-media > video, .portrait-media .yt-hero img{object-fit:contain !important;width:100% !important;height:100% !important}',
    '.record-video.portrait-media > video{max-height:80vh}'
  ].join('');
  (document.head || document.documentElement).appendChild(css);

  function mark(box, w, h) {
    if (!box || !w || !h) return;
    if (h > w * 1.05) {
      box.classList.add('portrait-media');
      box.style.setProperty('--media-ar', w + ' / ' + h);
      box.style.setProperty('--media-ar-num', String(w / h));
    } else if (box.classList.contains('portrait-media')) {
      box.classList.remove('portrait-media');
      box.style.removeProperty('--media-ar');
      box.style.removeProperty('--media-ar-num');
    }
  }
  function check(video) {
    if (!video || video.tagName !== 'VIDEO') return;
    var box = video.closest(BOXES);
    if (box) mark(box, video.videoWidth, video.videoHeight);
  }
  // loadedmetadata doesn't bubble, but it does reach a capturing listener,
  // so one listener covers every video, including ones added later.
  document.addEventListener('loadedmetadata', function (e) { check(e.target); }, true);
  // Videos whose size was read before this script ran.
  function sweep() { Array.prototype.forEach.call(document.querySelectorAll('video'), function (v) { if (v.readyState >= 1) check(v); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sweep, { once: true });
  else sweep();

  window.StoryholdMediaFit = { mark: mark, BOXES: BOXES };
})();
