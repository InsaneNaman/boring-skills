---
name: tweet-ideas
description: Turn the work just finished in a session into sharp tech-insight posts for X (Twitter) and Threads, each one proven by a real detail from the session, with two or three versions per idea and a 0–100 score for each version. Use when a piece of work wraps up (a feature ships, a migration lands, a bug is fixed, a refactor or research session ends) and the user wants something to post; when the user says "tweet ideas", "tweets", "one-liners", "threads post", "what can I post", "dev content" or "content from this"; and when the user asks to score, rank or improve a draft post.
---

# tweet-ideas

Write short posts that make a developer stop and think "true, I never framed it that way." Find the ideas in the session, write two or three versions of each, score every version, and let the user pick. The user posts; this skill never does.

Why the format and the score look like this, with sources: [EVIDENCE.md](EVIDENCE.md). Read it when the user questions a rule or a score.

## The bar

> Next.js is two products: an API and a build tool.
> vinext just proved you only need one of them.

1. **It reframes a familiar thing.** Every developer knows Next.js; few had split it in two.
2. **A real event proves it.** vinext runs Next.js apps with `next` uninstalled.
3. **The second line concludes.** It does not explain.
4. **No joke, no emoji, no hedge.** The idea carries it.

## An insight, not a fact

A fact says what happened. An insight is a new frame on a tool developers already use. For each fact from the session, ask "what does this show?" twice:

1. Fact: `next` is uninstalled and the app still runs.
2. Shows: the App Router conventions are separate from the Next.js compiler.
3. Shows: Next.js is now an API standard, and the build tool can be swapped.

Rung 3 is the post. Rung 1 is the proof inside it. A fact that stays a fact after two asks is dropped.

| Shape | Pattern |
|---|---|
| The split | X is really two things; this shows one is optional. |
| The hidden dependency | You think A depends on B. It depends on C. |
| The shift | X used to be Y. Now it is Z, and here is the sign. |
| The real cost | The cost of X is not where you think. It is here. |
| The analogy | X is becoming what Y became. |
| The signal | When you see X, it tells you Y. |

## Process

1. **List 15 raw facts** from the session: what a new tool shows about the old one, what did not change in a migration, where a stricter tool exposed a hidden assumption, a tool's own admissions (README caveats, "not supported" tables), a before/after number. Take numbers from `git diff --stat` and `git log`, and tool claims from the package README or docs. Never invent a number.
2. **Climb the ladder** for each fact. Keep the 5 best ideas, at least 3 shapes, at most 2 per shape.
3. **Write versions** of each idea:
   - **A, for X:** the sharpest form, under 280 characters, no link.
   - **B, for X:** the same idea with a different hook (the number first, a contrast, one short scoped question ending in "?").
   - **T, for Threads**, only when it adds something: a little more room, plus what to attach (a code screenshot, a before/after diff, a diagram).
4. **Cut 10 to 20 percent** of each version. Stop there: cutting more than about a third loses the detail that carries it.
5. **Score every version** (next section). Drop any version under 60 or any version that fails a gate. Drop an idea with no version left.

## The score (0–100)

| Criterion | Pts | Full points | Zero |
|---|---|---|---|
| Hook | 20 | Line one names one concrete thing (a tool, a number, a file) in common words and plain syntax, with one distinctive word or pairing, and leaves the *why* open | A warm-up ("Thread:", "I've been thinking"), or a line one so complete that nothing is left to read |
| New frame | 20 | A surprise that resolves: "X looks like Y; it is Z." A developer who knows the tool rethinks something | A changelog line or a known fact |
| Proof | 20 | One precise, checkable detail from this session: a version, a count, a timing, an error | Generic advice, a round guessed number |
| Reply pull | 15 | An expert can add a case, a counter-example or a number, and the author can answer | Nothing to answer, or a question that only asks for agreement |
| Quotable | 10 | One general, present-tense line a reader could repost to look sharp | Only makes sense inside the story |
| Fit | 15 | X: no link, no @-mention, one idea, reads in one pass. Threads: has an attachment | A link in the post, two ideas, a wall of text |

**Gates (a fail drops the version, whatever its score):** a claim this session did not prove; mocking a person, a team or a community; out-group framing ("X devs are…"); a tease that withholds the claim ("you won't believe…"); anything listed under the checks below.

Score like a strict editor. 90 or more is rare: the bar example above is about 85. Most good drafts land between 65 and 85. The score rates the draft, not the reach: an account's size, its Premium status and the hour it posts matter more, and no draft controls them.

## Voice

- Calm, precise, confident: a senior engineer thinking out loud.
- Tool names spelled the way the tool spells them (Next.js, TypeScript). Code in backticks, exactly as written.
- Dry wit only when the precision is the wit. No memes, no "lol", no self-deprecation bits.
- First person is fine when it reports a real event ("I removed `next` and the app still ran").
- A small negative stake (a cost, a footgun, a bug) lifts attention; hostility does not.
- No em dashes, no exclamation marks, no emoji, no hashtags, no links in the post.
- No hedges ("I think", "maybe"). If unsure, check it or cut the line.
- None of: delve, game-changer, unlock, unleash, leverage, elevate, seamless, robust, supercharge, streamline, revolutionize, "excited to share", "here's the thing", "let that sink in", "hot take", three stacked adjectives.

## Checks for every version

- It is a new frame, and one true detail from this session proves it.
- A developer who has never seen the project understands it.
- Every claim was seen this session: tool output, an error, a README line, a diff count.
- It is clean: no secrets, keys, env values, internal URLs or IPs; no employer, client, coworker or customer names; no personal data; no unreleased product names or prices; no unfixed security hole; no real table, column or domain names from private code.
- It is not a product update, a tutorial or a joke.

## Output

Show the posts as tables, so the user can compare versions and scores at a glance. Exactly this shape:

```
## Posts

| # | Idea | Ver | Score | Post |
|---|---|---|---|---|
| 1 | <idea, 6 words max> | A · X | **84** | <post> |
| 1 | | B · X | 77 | <post> |
| 1 | | T · Threads | 80 | <post> *Attach: <what>* |
| 2 | <idea> | A · X | **79** | <post> |

## Why the best version wins

| # | Best | Hook /20 | Frame /20 | Proof /20 | Reply /15 | Quote /10 | Fit /15 |
|---|---|---|---|---|---|---|---|
| 1 | A | 16 | 17 | 18 | 11 | 8 | 14 |

**Post first:** #<n><ver> [score]: <one-line reason>
**Reply bait:** #<n><ver>: <why people will answer>
**Notes:** <accuracy caveats, or none>
```

- Sort ideas by their best score, highest first. Bold the best score of each idea.
- Name the idea only on its first row; leave the cell empty on the rows below.
- Inside a cell, write `\|` for a pipe. Keep code in backticks. Put the attachment for a Threads version in the same cell, in italics.
- If the session had nothing worth posting, say so in one line. Never force a weak post.
- Never save drafts to a file and never post.

## After posting (only when asked)

- Answer replies in the first hour. A reply the author answers is the strongest signal in X's published ranking weights.
- Put a link in your own reply, not in the post.
