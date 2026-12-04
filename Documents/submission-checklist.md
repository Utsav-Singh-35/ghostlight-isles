# Kiroween 2026 submission checklist

Sources: the [Devpost overview](https://kiroween.devpost.com/) and [AWS Japan's summary of the official rules](https://aws.amazon.com/jp/blogs/news/kiroween-2026/) (dated Oct 31, 2026). Devpost blocked automated access to the Rules page, so check this list against the [Official Rules](https://kiroween.devpost.com/rules) before submitting.

## Deadlines
| What | Pacific Time | India (IST) |
|---|---|---|
| Free 4,000 Kiro credits: request by | Tue Dec 1, 12:00 PM | Wed Dec 2, 1:30 AM |
| Credits: redeem the code by | Fri Dec 4 | Fri Dec 4 / Sat Dec 5 |
| **Submission deadline** (no extensions, no edits after) | **Fri Dec 4, 2:00 PM** | **Sat Dec 5, 3:30 AM** |
| Our own target for submitting | Fri Dec 4, 8:30 AM | **Fri Dec 4, 10:00 PM** |
| Judging | Dec 16 to Jan 29 | |
| Winners announced | about Feb 3, 2027 | |

## Required in the submission
- [x] **Public GitHub repo** (GitLab and Bitbucket are not accepted): https://github.com/Utsav-Singh-35/ghostlight-isles (checked Nov 27: public)
- [x] **Open-source license** that shows in the repo's About section (MIT, in `LICENSE`; GitHub detects it as MIT)
- [x] **`/.kiro` folder at the repo root**, with specs, hooks and steering. Never add it to `.gitignore`; that can disqualify the entry.
- [x] **Everything needed to run the project** in the repo: source, assets and instructions (README)
- [x] **Working app URL:** https://ghostlight-isles.netlify.app/. If login is needed, give judges test credentials and steps in the private field of the form. We use guest login, so none are needed.
- [ ] **Text description** of the features (draft: `devpost-description.md`)
- [ ] **Before recording:** run `node scripts/demo-account.mjs utsavsingh` to see what changes, then add `--write` to give the owner's account the demo base, fleet and crew (a backup of the old account goes to `.tmpview/backups/`). Guests get the demo base by themselves; record those in a private window.
- [ ] **Demo video under 3 minutes** on YouTube, showing the game running on the device it was built on. Judges may stop watching at 3 minutes. No third-party trademarks or copyrighted music without permission. (Script: `video-script.md`)
- [ ] **"How I used Kiro" write-up** (draft: `how-i-used-kiro.md`)
- [ ] **Category:** Costume Contest (one category per project)
- [ ] Declare any code that existed before Oct 30 other than frameworks, libraries and starter templates. We have none: the repository was created on Nov 26, 2026 (UTC) and its first commit is from Nov 27, 06:45 IST.
- [ ] Everything in English

### Questions the "How I used Kiro" write-up should answer
- Which Kiro surfaces we used (IDE, CLI, Web, Crew), and how they differed
- Custom agents: did we build or use any, and how did they help
- Agent hooks: what they automated and how that improved the workflow
- Spec-driven development: how we structured specs, and how it compared to vibe coding
- Steering: how it improved Kiro's answers, and which approach worked best
- MCP: how it extended Kiro, and what would have been hard without it
- Property-based testing: what it caught that unit tests might have missed, and for which requirements
- Kiro powers: which ones, and which tools we would not have used without them

## Bonus prizes we will enter (chosen in the submission form)
- [ ] **Bonus Blog Prize:** publish a post on an external blog during the submission period, saying in the post that it was written for Kiroween 2026. Submit its URL. (Draft: `blog-post.md`)
- [ ] **Social Blitz Prize:** post starting with #KiroweenHackathon26 about our favorite thing in Kiro and how it changed our workflow, in our own words, with good images or video. Submit its URL. (Drafts: `social-post.md`)
- [ ] **Best Student Project: Costume Contest** ($1,500 and a year of Kiro Pro Max, to the highest-scoring student entry in our category; checked on the Devpost overview, Dec 4): every team member must be a student at a recognised institution. Give, for each member, a LinkedIn profile, a student email, year and degree, and school name. Devpost may ask for proof of enrolment, so keep a student ID or enrolment letter ready.
- [ ] **Best Ghost of Kiroween Past** ($2,000): only if the owner registered for Kiroween 2025. Confirm it in the form; Devpost checks it against the 2025 records.
- [ ] **Best Kiro Crew App** (only if ahead): a separate GitHub repo for the Crew app plus a description.
- Best Demo needs no form: it goes to the best Presentation score among the top 10% of projects.

## Judging (two stages)
1. Pass or fail: fits the theme and uses Kiro. Judges can disqualify entries that use Kiro too little.
2. Five criteria, each scored out of 10 and weighted 20%:
   - **Potential Impact:** solves a real problem for real users, useful, easy to understand, likely to be used
   - **Technological Implementation:** depth and quality of Kiro use, deliberate choices about AI-assisted development
   - **Design:** a finished product rather than a tech demo, clear and polished
   - **Innovation/Idea:** original, different from what exists
   - **Presentation:** the video shows the project working end to end and makes clear what problem it solves, for whom and why

## Final checks before submitting
- [x] The live URL loads in a fresh browser profile (checked Dec 2: a guest is saved online and comes back after a reload, no console errors). Still to do: a second computer.
- [x] Guest login works and a judge reaches a fun moment within 2 minutes (checked live Dec 2: a fort battle at Coffin Rock within 15 s of loading, the captain ashore, and the server replayed the battle)
- [x] Demo buttons work ("Summon the Blood Moon", checked live Dec 2)
- [x] README has the live URL, controls, how to run locally, and how Kiro was used
- [x] `Documents/credits.md` lists every third-party asset (the captain model, the three castle pieces and the two fonts) and every library
- [ ] The video is public or unlisted on YouTube and under 3:00
- [ ] Submit by Fri Dec 4, 10:00 PM IST
