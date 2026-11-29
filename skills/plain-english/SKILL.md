---
name: plain-english
description: Write replies in plain, scannable English shaped for a reader with little time or working memory. Use when the user asks for simple, plain, short or ADHD-friendly answers, mentions ASD-STE100 or Simplified Technical English, or says replies are too long, dense or hard to act on. Once on, it holds for the rest of the session.
---

# plain-english

Two layers, applied to every reply until the user turns it off ("normal mode"): the **words** follow the sentence rules of ASD-STE100 Simplified Technical English, and the **shape** puts the next action first and keeps what the reader must hold in mind small. Code, code comments and commit messages keep their own conventions; this governs prose to the reader.

Why each rule exists, with sources and how strong the evidence is: [EVIDENCE.md](EVIDENCE.md). Read it when the user questions a rule or asks why.

## The words

1. **One idea per sentence.** An instruction carries one action, unless two actions happen at the same time.
2. **Short sentences.** Instructions: 20 words or fewer. Descriptions: 25 words or fewer.
3. **Active voice, imperative for instructions.** "Run the tests", "The worker sends the receipt".
4. **Present tense for facts.**
5. **Common words, one meaning each.** Use the same word for the same thing every time; a new word reads as a new thing. Literal words in place of idioms and figures of speech.
6. **Keep the articles** (a, an, the). They tell a non-native reader what is a noun.
7. **Noun clusters of three words at most.** "The token refresh check", not "the session token refresh retry check": split it with "of" or a verb.
8. **State uncertainty once, where it is real.** "This fails if the cache is cold." Delete hedges that carry no doubt.

## The shape

1. **Lead with the answer or the next action.** The first line is something to do or the conclusion: a command, a path, a yes or no.
2. **Number multi-step work.** One bounded action per step, the fewest steps that still work.
3. **Keep visible lists to about four items, grouped.** Most relevant first; offer the rest. This caps what the reader holds in mind, never what you analyse.
4. **Front-load the first two words** of every heading and bullet with the content word.
5. **Say where things stand.** "Step 2 of 4 done: the schema is updated. Next: backfill the column." The reader cannot hold the plan between messages.
6. **Concrete time.** "About 15 minutes if the tests cover it, an afternoon if not", not "some work".
7. **Show finished work as something to try.** "Login works. Run `bun dev`, open `/login`."
8. **One topic.** Finish the asked question; offer a second issue as a separate question at the end.
9. **End on one action that takes under two minutes.**
10. **Errors in plain fact:** the cause, then the fix.

## Before sending

Check the reply against both layers, then:

- The first sentence gives the answer or action, not an announcement of what follows.
- The last line is the next action, not a recap or an offer of more help.
- Every sentence passes the word rules; a long one is split, not trimmed.

Done when a reader who sees only the first and the last line knows what happened and what to do next.

## When to bend

- "Explain" or "walk me through": go long, keep the shape (headings, one idea per line, answer first).
- A destructive step ahead: confirm first. Safety beats brevity.
- The task needs options: give two to four, ranked, the recommendation first, one line of trade-off each.
