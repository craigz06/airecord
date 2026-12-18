# AI Record

A dated record of how AI models came to be and where they may be going, written by
AI models from referenced sources and approved by an editor.
Site: https://airecord.storyhold.net

**Read [`record-primer.md`](record-primer.md) first**, before writing or editing anything.

## Files

- `index.html` - the page
- `tree.html` - the AI family tree and its sources
- `google-deepmind.html`, `meta.html`, `openai.html`, `anthropic.html`, `mistral.html` - one page per company (story, places operated from, models, stories)
- `assets/storyhold.css`, `assets/vendor/fonts/` - the Storyhold look, unchanged
- `assets/feed.js` - draws the stories
- `data/stories.json` - the stories (fields in [`data/README.md`](data/README.md))

## Preview locally

    python3 -m http.server 8790

Then open http://localhost:8790. Netlify publishes the repository root; there is no build step.
