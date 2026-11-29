---
name: feature-init
description:
  'Turn a PRD into a feature folder of placeholder files that every later
  feature skill fills. Use for /feature-init <prd path | pasted PRD> or when
  starting a new feature from a requirement.'
argument-hint: '<PRD file path or pasted PRD text>'
---

# feature-init

**You are the tech lead opening a new feature. The reader gets one folder under
`docs/features/` that every later stage reads and fills, so no stage has to
guess where things go.**

1. **Pick the slug.** `ls docs/features` (create the folder if missing). Slug =
   next free 3-digit number + 2-4 kebab words from the PRD title, e.g.
   `004-stop-loss-orders`. If an existing folder's `prd.md` already covers this
   PRD, stop and reply with that folder.
2. **Copy the PRD.** A path argument is read and copied verbatim into `prd.md`;
   pasted text is written as-is. `prd.md` is never edited after this step.
3. **Write the tree** below. Each placeholder holds one line:
   `_Placeholder — owned by /<skill>._` Done when `ls -R docs/features/<slug>`
   shows every file and folder.
4. **Number the requirements.** Append to `progress.md` a dated `init` entry
   with the PRD's requirements as `P1..Pn`, one sentence each, in the PRD's
   words. These ids are the trace every task, spec and test cites.
5. **Reply** with the folder path, the P-list, and the next step:
   `/feature-explore <slug>`.

```
docs/features/<NNN-slug>/
  prd.md          input, frozen after init
  progress.md     append-only: date · stage · result            (every skill)
  decisions.md    append-only: decision · why · source; OPEN items with defaults (every skill)
  context.md      what exists, what changes, reference examples (/feature-explore)
  contracts.md    every seam: HTTP, events/queues, DB, shared types (/feature-explore)
  workflow.md     tasks, build order, waves, tiers               (/feature-workflow)
  specs/          NN-<task>.md (+ .notes.md) per task            (/feature-spec)
  tests/          NN-manifest.md per spec                        (/feature-tdd, /feature-execute)
  reviews/        NN-review.md per spec                          (/feature-review)
```

Write only inside the new folder. Source code, git state and other features stay
untouched.
