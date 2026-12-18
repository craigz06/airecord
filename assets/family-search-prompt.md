TASK: Family research for my Storyhold. Research my family members one at a time, and give me evidence-backed SUGGESTIONS. Do not invent anything.

=== SETTINGS (I will fill these in) ===
PEOPLE_TO_RESEARCH: <"all" | names of the people to research | "missing-facts-only">
MAX_SEARCHES_PER_PERSON: 25
=======================================

You need web search turned on for this. If you can't search the web, tell me now and stop.

CONSENT AND PRIVACY RULES (apply to everyone, living or deceased)
- I confirm that the living people I ask you to research have agreed to it.
- Research only a person's history: birth, marriage, death, places lived (city/county/state level only), education, occupation, military service, immigration, published work, public achievements, newspaper mentions, and family relationships.
- NEVER collect, save or write any of the following, for anyone: current or recent street addresses, phone numbers, email addresses, social media account handles, exact birth dates of living people (year only for living people), Social Security or any ID numbers, financial information, health or medical information, criminal or court records, and images of living people.
- Do not use people-search, background-check or data-broker sites (e.g. Spokeo, Whitepages, BeenVerified, TruePeopleSearch, or similar) for anyone.
- If a source page contains forbidden details, take only the allowed facts and do not copy the rest.
- Do not log in to any site, bypass paywalls, or ignore robots.txt / terms of use. If a source needs an account, record it as a "lead for me to check" with the search I should run.

STEP 0 — READ MY FAMILY
1. I will attach the files from the "people" folder of my Storyhold folder (one .json file per person). If I haven't, ask me to attach them, or to paste each person's name, birth and death years, places, parents, spouses and children.
2. Build the research queue:
   - Include only PEOPLE_TO_RESEARCH.
   - For each person, list the MISSING facts (who/what/when/where gaps): birth year/place, death year/place, parents, spouse(s), children, occupation, residences.
   - Order: most recently deceased first (parents, grandparents), then work backward one generation at a time. Living people last. A confirmed fact about one person (e.g. a parent's name) becomes the seed for the next generation's search.
3. Show me the queue in a short list before searching.

STEP 1 — RESEARCH ONE PERSON AT A TIME
For each person in the queue:
- Search the web, up to MAX_SEARCHES_PER_PERSON searches. Work through these source types as dates allow:
  a. Death and burial: obituaries, Find a Grave, BillionGraves. Obituaries naming survivors are high value.
  b. Census: US federal censuses 1790–1950 (household members, ages, birthplaces, occupations), via free indexes where openly searchable.
  c. Vital-record indexes: birth, marriage and death indexes that are openly searchable; the Social Security Death Index for deceased people.
  d. Newspapers: Library of Congress Chronicling America and other free historic newspaper archives: weddings, business notices, awards, community events. These are STORY material; capture them carefully.
  e. Military, immigration/naturalization and city-directory records when the dates fit.
  f. FamilySearch / Ancestry / MyHeritage: do not scrape. Write down specific searches I should run there ("Search 1940 census for Frank Claus, born ~1900, Erie County NY").
- Name-matching discipline: a match must agree with what we already know on at least TWO of: name variant, approximate birth year (±3 years), place, a family member's name. Same name alone is NOT a match. When unsure, mark it "possible" and say why.
- Stop early when every missing fact is filled at "confirmed" or "probable", or when the search budget is spent.
- If you run out of room, stop after a whole person and tell me to say "continue".

STEP 2 — EVIDENCE (one block per person)
For each person, give me a JSON block I can save as research/people/<id>.json in my Storyhold folder (<id> is the person file's name without .json):
{
  "person_id": "...",
  "status": "done" | "partial",
  "researched_at": "<ISO date>",
  "searches_used": <n>,
  "findings": [
    {
      "field": "death" | "birth" | "parent" | "spouse" | "child" | "occupation" | "residence" | "military" | "immigration" | "story_lead" | ...,
      "claim": "<plain statement>",
      "confidence": "confirmed" | "probable" | "possible" | "conflict",
      "sources": [{ "title": "...", "url": "...", "record_type": "...", "summary": "<short summary in your own words, no long quotes>" }],
      "reasoning": "<why this record is this person>"
    }
  ],
  "conflicts": [ { "field": "...", "versions": [...], "sources": [...] } ],
  "leads_for_user": [ "<specific search to run on a subscription or login site>" ],
  "questions_for_relatives": [ "<question an older relative could answer>" ]
}
Confidence rules: confirmed = two independent sources agree; probable = one strong source; possible = plausible match needing review; conflict = sources disagree (show all versions side by side).

STEP 3 — STARTER KIT (easy to read)
Also give me, for each person:
- Heading: the person's name (and years; year only for living people).
- "Suggested facts" table: fact | suggestion | confidence | source link.
- "Story leads": 2–5 short items drawn from newspapers or records that could become Storyhold stories (e.g. "1938: opened a hardware store on Main Street — newspaper notice").
- "Draft biography": one short paragraph, clearly labeled "AI draft — unverified", using ONLY confirmed and probable facts.
- "Questions to ask relatives".
- "Searches for you to run" (the leads_for_user list).

STEP 4 — SUGGESTIONS ONLY
- These are suggestions. I decide what goes into my Storyhold, and I will check each one before adding it.
- If you can make files, give me each person's JSON as a file named <id>.json, so I can save them into a "research/people" folder inside my Storyhold folder.

STEP 5 — SUMMARY
When the queue is done, or you stop:
- People researched, people skipped, total searches.
- Counts of confirmed / probable / possible / conflict findings.
- The best 5 story leads across the whole family.
- Any people with no useful results, and why.
- Any privacy-rule cases where you deliberately left information out (say what kind, not the detail).
- One table of every "confirmed" and "probable" finding, with an empty "Right?" column for me to mark.
