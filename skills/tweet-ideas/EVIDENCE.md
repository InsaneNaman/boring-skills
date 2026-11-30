# How tweet-ideas was built, and why

What we read while making this skill, and which rule each source shaped. Ratings: **strong** (randomized or large controlled sample), **moderate** (observational, smaller, or lab-only), **weak** (vendor data, old, or contested). "Inference" marks a step from the evidence to developer posts that no study tested directly. Figures marked [unverified] come from summaries because the full paper did not load; check them before quoting them.

## How we got here

1. **The starting point** was a hand-written skill from our own use: the "insight, not fact" ladder, the six shapes and the Next.js/vinext bar example. Those came from what we liked posting, not from data.
2. **Platform research**: the open-source X ranking code and large engagement datasets (Buffer, Meta's own explainer). This set the platform rules: no link, answer replies, avoid negative feedback.
3. **Scientific papers** on virality, headline A/B tests, wording, memorability and persuasion. These moved the rubric: the hook went up (most causal evidence), reply pull went down (questions mostly go unanswered), "quotable" was added (sharing motives, memorability), and hostility became a gate instead of points.

## Platform ranking

| Rule | Evidence | Strength |
|---|---|---|
| Replies the author answers matter most to X | 2023 heavy ranker weights ([twitter/the-algorithm-ml](https://github.com/twitter/the-algorithm-ml/blob/main/projects/home/recap/README.md)): reply the author engages with +75, reply +13.5, profile click +12, retweet +1, like +0.5, negative feedback −74, report −369. The 2026 ranker ([xai-org/x-algorithm](https://github.com/xai-org/x-algorithm)) predicts about 25 actions including reply, quote, dwell, mute, block and report; its weights are not public. | strong (2023), moderate (now) |
| No link in the post on X | Buffer, 18.8M posts, 2024–2025: link posts from non-Premium accounts fell to near zero engagement ([Buffer](https://buffer.com/resources/links-on-x/)); Nieman Lab 2026, 18 publishers ([Nieman Lab](https://www.niemanlab.org/2026/04/do-links-hurt-news-publishers-on-twitter/)). X says the cause is lower engagement, not a penalty. Same advice either way. | moderate |
| Text on X, an attachment on Threads | Buffer, 45M+ posts: X median engagement text 3.56%, image 3.40%, link 2.25%; Threads video 5.55%, image 4.55%, text 2.79% ([Buffer](https://buffer.com/resources/data-best-content-format-social-media/)). Meta's [Threads ranking explainer](https://transparency.meta.com/features/explaining-ranking/ig-threads-feed/) lists replies, follows and dwell. | moderate |
| A relevant image can help | Li & Xie 2020, *Is a picture worth a thousand words?*, JMR, [doi:10.1177/0022243719881113](https://doi.org/10.1177/0022243719881113): on Twitter, relevant images raised engagement [effect range unverified]. | moderate |

## The hook (20 points)

| Rule | Evidence | Strength |
|---|---|---|
| Concrete, but leave the *why* open | Aubin Le Quéré & Matias 2025, *Scientific Reports* ([PMC11704130](https://pmc.ncbi.nlm.nih.gov/articles/PMC11704130/)), 8,977 Upworthy A/B tests: concreteness has an inverted-U effect. More concrete helps vague headlines; about half of headlines were already too concrete and lost about 10% relative CTR. | strong |
| Common words, plain syntax | Shulman, Markowitz & Rogers 2024, *Science Advances*, 30,000+ headline A/B tests (Washington Post and Upworthy): simpler headlines got more clicks; small effect (about 0.1 point of CTR). Pancer et al. 2019, *J. Consumer Psychology*, [doi:10.1002/jcpy.1073](https://doi.org/10.1002/jcpy.1073): easier-to-read posts got more likes, comments and shares. | strong (small effect) |
| One distinctive word or pairing | Danescu-Niculescu-Mizil et al. 2012, *You had me at hello*, ACL ([arXiv:1203.6360](https://arxiv.org/abs/1203.6360)), 2,197 matched quote pairs: memorable lines use distinctive words in common syntax, and are general and present tense. Measures memorability, not sharing. | strong (memorability), inference (sharing) |
| A small negative stake | Robertson et al. 2023, *Nature Human Behaviour*, [doi:10.1038/s41562-023-01538-4](https://doi.org/10.1038/s41562-023-01538-4), about 12,000 randomized Upworthy tests: each negative word +2.3% CTR, each positive word −1.0%. Real but small. | strong |
| No tease that withholds the claim | Molina et al. 2021, CHI, [doi:10.1145/3411764.3445753](https://doi.org/10.1145/3411764.3445753): clickbait did not raise curiosity or clicks; readers leaned to plain headlines. Clickbait also lowers trust in the source. | moderate |

## New frame and proof (20 + 20 points)

| Rule | Evidence | Strength |
|---|---|---|
| A surprise that resolves | Berger & Milkman 2012, *What Makes Online Content Viral?*, JMR, [doi:10.1509/jmr.10.0353](https://doi.org/10.1509/jmr.10.0353), about 7,000 NYT articles with controls: awe, surprise, interest and practical value predict sharing [per-SD figures unverified]. Vosoughi, Roy & Aral 2018, *Science*, [doi:10.1126/science.aap9559](https://doi.org/10.1126/science.aap9559): novel content spread farther and faster (novelty as the cause is inferred). Topolinski & Reber 2010, [doi:10.1177/0963721410388803](https://doi.org/10.1177/0963721410388803): a sudden "aha" feels true and pleasant. | strong (observational), moderate (mechanism) |
| Informative beats vague | Tan, Lee & Pang 2014, ACL, [doi:10.3115/v1/P14-1017](https://doi.org/10.3115/v1/P14-1017): 11,404 pairs of tweets by the same author about the same URL, so fame and topic are held fixed. The more informative wording won: more numbers, proper nouns, verbs; headline-like, more general, easier to read. @-mentions did not help. Wording matters, but modestly (people pick the winner 61% of the time). | strong |
| One precise, checkable number | Jerez-Fernandez et al. 2014, *Psychological Science*, [doi:10.1177/0956797613504301](https://doi.org/10.1177/0956797613504301): precise numbers read as expertise. Xie & Kronrod 2012, *J. Advertising*: precision persuades low-skeptic readers more. Developers are skeptical, so the number must be real. | moderate |
| Concrete, first-hand detail | Packard & Berger 2021, *J. Consumer Research*: concrete language raised satisfaction and real purchases. Packard, Moore & McFerran 2018, JMR: "I" outperformed "we". | strong (concreteness), moderate (first person), inference (posts) |

## Reply pull (15 points) and quotable (10 points)

| Rule | Evidence | Strength |
|---|---|---|
| Reply pull matters, but less than the code weight suggests | The +75 / +13.5 weights reward replies, but most questions on Twitter get no reply (Paul et al. 2011, ICWSM). Questions get more and faster answers when they are short, end in "?" and are scoped (Teevan, Morris & Panovich 2011, ICWSM, [doi:10.1609/icwsm.v5i1.14159](https://doi.org/10.1609/icwsm.v5i1.14159), field experiment, N = 282). So the skill rewards claims experts can add to, and allows one scoped question. | strong (weights), moderate (questions) |
| A line the reader can repost to look sharp | Berger 2014, word-of-mouth review, *J. Consumer Psychology*, [doi:10.1016/j.jcps.2014.05.002](https://doi.org/10.1016/j.jcps.2014.05.002): people share to manage how others see them. Berger & Iyengar 2013: written channels push people to share more interesting things. Plus the memorability features above. | strong (motive), inference (rule) |

## Fit and gates

| Rule | Evidence | Strength |
|---|---|---|
| Cut 10–20%, not more | Gligorić, Anderson & West 2019, CSCW ([arXiv:1909.02565](https://arxiv.org/abs/1909.02565)), 27,000 paired votes: rewrites 10–20% shorter won; cuts beyond 30–40% lost. Crowd judgments, not retweets. | moderate |
| Not "shorter is always better" | Tan 2014 (above): the longer, more informative tweet won in same-author pairs. | strong |
| Hostility is a gate, not a lever | Rathje, Van Bavel & van der Linden 2021, PNAS, [doi:10.1073/pnas.2024292118](https://doi.org/10.1073/pnas.2024292118), 2.7M posts: each out-group word raised share odds about 67%, and also angry reactions. Brady et al. 2017, PNAS, [doi:10.1073/pnas.1618923114](https://doi.org/10.1073/pnas.1618923114): moral-emotional words +20% retweets, but Burton et al. 2021, *Nature Human Behaviour*, [doi:10.1038/s41562-021-01133-5](https://doi.org/10.1038/s41562-021-01133-5), showed the method finds effects in random words too. Add X's −74 and −369 weights for mute and report, and the cost to the author's reputation. | strong (effect exists), strong (risk) |
| Light wit is fine, mocking is not | Yeo et al. 2021, *Public Understanding of Science*, and Cacciatore et al., JCOM (N = 1,524): humour made scientists more likable and drew comments; satire lowered likability. | moderate |

## Folklore the skill does not use

- **Hashtags, emoji, exclamation marks.** The evidence is mixed (Suh et al. 2010 found a link with retweets; a brand study found none; emoji results point both ways) and none of it comes from developer audiences. Skip them.
- **"Ask a question for engagement."** Most questions go unanswered (Paul 2011), and no study ties questions to reposts.
- **"Talk to the reader with 'you'."** No effect in the same-author tests (Tan 2014).
- **Curiosity-gap hooks.** They often lose to plain headlines (Molina 2021).
- **Multi-post threads beat single posts; a best hour to post; first-30-minute windows.** No controlled study found. The 48-hour cutoff is the only time rule in X's code.
- **Hacker News titles.** No peer-reviewed title study found; front-page position dominates.

## What this evidence cannot tell you

Most studies measure news headlines, brand posts or political tweets, not developer insight posts. Effects of wording are real but modest next to account size, Premium status and timing. The score is a checklist for a strong draft, not a reach forecast.
