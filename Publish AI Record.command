#!/bin/zsh
# Double-click to publish the AI page of your Storyhold to airecord.storyhold.net
# (Craig, January 1, 2027). Write the AI stories in your own Storyhold, on the AI
# page; this copies them here. It shows what it would do and asks first.
#   1. backs up your folder (~/Projects/Storyholds/!Craig) to its private GitHub copy
#   2. copies new and changed AI stories, with their photos and videos (from_storyhold.py)
#   3. runs the site's tests
#   4. commits and pushes; Netlify publishes the site within a minute or two
# Nothing is taken off the site. If a step fails, it stops and nothing is published.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
FOLDER="$HOME/Projects/Storyholds/!Craig"
finish() { echo ""; [ -t 0 ] && read -k 1 "?Press any key to close."; exit "${1:-0}"; }

if [ -n "$(git status --porcelain)" ]; then
  echo "This site folder has changes that aren't saved to GitHub yet:"
  git status --short
  echo "Nothing was published. Ask Claude to look at them first."
  finish 1
fi
git pull -q --ff-only origin main || { echo "Couldn't get the latest site from GitHub. Nothing was published."; finish 1; }

python3 -I from_storyhold.py
case $? in
  0) finish 0 ;;   # nothing to publish
  2) ;;            # something to publish
  *) echo "The check failed (see above). Nothing was published."; finish 1 ;;
esac
echo ""
# PUBLISH_YES=1 answers yes, for Claude when Craig has already said to publish.
if [ -n "$PUBLISH_YES" ]; then answer=y; else read -k 1 "?Publish this to airecord.storyhold.net? (y/n) " answer; echo ""; fi
[ "$answer" = "y" ] || { echo "Nothing was published."; finish 0; }

# 1. Back up the AI page and its stories in your folder.
if [ -d "$FOLDER/.git" ]; then
  ids=($(python3 -I -c "import json,sys; print(' '.join(json.load(open(sys.argv[1]))['stories']))" "$FOLDER/people/ai.json"))
  files=("people/ai.json")
  for id in $ids; do [ -f "$FOLDER/stories/$id.json" ] && files+=("stories/$id.json"); done
  git -C "$FOLDER" add -- $files
  if ! git -C "$FOLDER" diff --cached --quiet; then
    git -C "$FOLDER" commit -q -m "AI page backed up before publishing the AI Record" && git -C "$FOLDER" push -q \
      || { echo "The backup of your folder didn't finish. Nothing was published."; finish 1; }
    echo "Your folder is backed up."
  fi
fi

# 2. Copy.
python3 -I from_storyhold.py --apply || { echo "The copy failed. Nothing was published."; git checkout -q -- . ; git clean -qfd -- stories photos videos; finish 1; }

# 3. Test.
if ! python3 -m unittest discover -s tests -q > /tmp/airecord-tests.txt 2>&1 || ! node --test tests/*.test.mjs >> /tmp/airecord-tests.txt 2>&1; then
  tail -20 /tmp/airecord-tests.txt
  echo "A test failed. Nothing was published; the site folder still has the copied files for Claude to look at."
  finish 1
fi

# 4. Publish.
git add -A
git commit -q -m "AI Record: stories from the AI page of Craig's Storyhold, $(date '+%Y-%m-%d %H:%M')" \
  && git push -q origin HEAD:main \
  || { echo "The push to GitHub failed. Nothing was published."; finish 1; }
echo ""
echo "Published as $(git log -1 --format=%h). airecord.storyhold.net shows it within a minute or two."
finish 0
