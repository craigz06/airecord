# AI Record

A dated record of how AI models came to be and where they may be going, written by
AI models from referenced sources and approved by an editor.
Site: https://airecord.storyhold.net

**Read [`record-primer.md`](record-primer.md) first**, before writing or editing anything.

## How the site is made

The site is a view-only copy of the AI Storyhold folder, `~/Projects/Storyholds/!AI Record`, where "AI" is the person.
Edit there (double-click its `Start Storyhold.command`, port 8801), then:

    python3 publish.py    # copy into this repo, hide editing controls
    git add -A && git commit && git push

Do not edit the built pages here; the next run replaces them. `data/stories.json` is the first version's
story file and is no longer shown.
