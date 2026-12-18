// A story's YouTube hero (story.youtube_url), shared by lifeline.html,
// view/person.html and lifeline-public.html. It shows the video's thumbnail
// with the .hero-play button (styled by each page); the youtube-nocookie
// player is only loaded once someone clicks. A local hero_video wins over
// the link: the pages only render this when there is no hero_video.
(function () {
  'use strict';
  // watch?v=, youtu.be/, shorts/, embed/ and live/ links; '' when none.
  function videoId(url) {
    var m = String(url || '').trim().match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
    return m ? m[1] : '';
  }
  var component = {
    props: { url: String, title: String },
    emits: ['play'],
    data: function () { return { playing: false }; },
    computed: { id: function () { return videoId(this.url); } },
    watch: { id: function () { this.playing = false; } },
    methods: { play: function () { this.playing = true; this.$emit('play'); } },
    // A YouTube Shorts link is a tall (9:16) video: its box takes that shape,
    // as a portrait video file's does (assets/media-fit.js).
    mounted: function () {
      if (!/\/shorts\//.test(String(this.url || ''))) return;
      var box = this.$el && this.$el.parentElement;
      if (box && window.StoryholdMediaFit) window.StoryholdMediaFit.mark(box, 9, 16);
    },
    template:
      '<div class="yt-hero">' +
      '<iframe v-if="playing" :src="\'https://www.youtube-nocookie.com/embed/\' + id + \'?autoplay=1\'" :title="title" ' +
      'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
      'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>' +
      '<template v-else>' +
      '<img :src="\'https://img.youtube.com/vi/\' + id + \'/hqdefault.jpg\'" :alt="title" loading="lazy" @click.stop="play">' +
      '<button type="button" class="hero-play" :aria-label="\'Play video: \' + title" @click.stop="play"></button>' +
      '</template></div>'
  };
  var api = { videoId: videoId, component: component };
  // package-netlify.js reads videoId() too, for the story share pages.
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.StoryholdYouTube = api;
})();
