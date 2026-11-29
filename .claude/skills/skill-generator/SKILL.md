---
name: skill-generator
description:
  'Create a new skill or rewrite an existing one as a short, reliable SKILL.md
  for this repo. Use for /skill-generator <idea | skill name | path>, or when
  asked to make, update, slim, or fix a skill.'
argument-hint: '<what the new skill does | existing skill name or path>'
---

# skill-generator

**You write skills the way a senior engineer writes a runbook for a sharp
colleague: one job, a few ordered moves, a clear finish line, nothing the model
already does by default. A good skill is short enough to read in a minute and
gives the same process every run.**

1. **Pin the job.** In one line each: what comes in (the argument), what goes
   out (file path or reply), and the done-when check. Two outputs with different
   readers means two skills. For an update, read the whole old skill and its
   sibling files first, then list what it actually has to do; that list is the
   spec, the old text is not. Every feature on that list survives a slim-down or
   rework unless the user drops it; map each to its new place.
2. **Check the neighbours.** List `.claude/skills/` and `~/.claude/skills/`. A
   skill that already owns part of this job gets extended or pointed at by name,
   never copied. Read the files other skills already leave behind
   (`feature-init` placeholders, `context.md`, `progress.md`, `decisions.md`,
   specs, manifests, reviews): the new skill reads and fills those first and
   searches only for the gaps. Grep the other skills, agents and scripts for
   anything that parses this skill's output
   (`grep -rn '<heading or file name>' .claude`), and update them in the same
   change when the output shape moves. **Feature family** (`feature-*` skills
   and the `docs/features/<slug>/` files they write): each skill owns one stage
   and no two files tell the same thing. Today: `feature-init` = folder +
   `prd.md` + P-ids; `feature-explore` = `context.md` (what exists, what
   changes, reference examples) + `contracts.md` (every seam);
   `feature-workflow` = `workflow.md` (tasks, waves, tiers); `feature-spec` =
   `specs/NN-*.md` (EARS, contracts, changes, edge cases, TDD test plan) gated
   by `scripts/check-spec.sh`; `feature-worktree` =
   `../Unlovable-worktrees/<slug>-NN`; `feature-tdd` = red tests +
   `tests/NN-manifest.md` + `tests/NN-tests.sha`; `feature-execute` = production
   code until green + verify results; `feature-review` = `reviews/NN-review.md`
   via the `code-reviewer` and `review-fixer` agents; `feature-build` = the
   orchestrator over all of them. Repo rules live once in `.claude/CLAUDE.md` (§
   Layers, Reference examples, Tests, Verify, Repo checks) and `.claude/rules/`;
   skills point there instead of restating them. Before writing a new one, read
   its siblings' output sections, give the new skill an aspect none of them
   covers, and where it needs a sibling's content, link to that file in one line
   instead of retelling it. A new skill that only re-explains is not needed.
3. **Write the frontmatter.** `name` = folder name, kebab-case. `description` is
   always in context, so it carries two things only: what the skill does, then
   `Use for /<name> <args> or when <trigger>`, one trigger per distinct case,
   under 300 characters. Add `argument-hint` when it takes arguments. Add
   `disable-model-invocation: true` when only a typed `/<name>` should fire it.
   Add `allowed-tools` only for a script the skill runs every time.
4. **Write the body in this shape**, and stop there:
   - `# <name>`, then one bold identity line: who the agent is while running it
     and what the reader gets.
   - 3 to 7 numbered moves. Each starts with a verb and ends on something
     checkable (a file exists, a count matches, a command prints a line). Put
     the condition before the action.
   - The output shape as a bullet list or a short template, when the skill
     writes a file. Reuse a layout that already exists for that file. For a doc
     a person reads: few headings (bold lead-ins inside them), no tables, a
     Mermaid diagram where a picture is faster, a reader who is new to the topic
     (plain words, each term explained once, one concrete example), and a human
     voice with no brochure or chatbot phrasing. A status doc updates in place
     on a re-run.
   - One closing paragraph on voice and scope: who the output is for, what the
     skill writes, what it leaves alone.
5. **Plan the context.** Inline what every run needs. Material only some runs
   reach goes in a sibling file (`reference.md`, `template.md`) behind a line
   that says when to read it. The skill tells the agent to grep or read files in
   parts, to put big results in the output file, and to reply with a summary
   plus the path. A subagent is earned only for bulk reading that would flood
   the main context: one agent per item, it returns a summary, checks run in
   bash. When none is earned, say "work alone, no subagents" in the skill: a
   broad step like "check each item in every app" gets fanned out to agents
   unless the skill says otherwise. A script is earned only for a step that is
   mechanical, runs every time, and goes wrong by hand; it prints the few lines
   the agent needs, and the skill calls it by path from the repo root
   (`bash .claude/skills/<name>/scripts/<x>.sh`).
6. **Prune, sentence by sentence.** Delete the whole sentence when it:
   - says what the model does anyway (be careful, be thorough, read the file
     first);
   - restates what one `ls`, `--help`, config file, or `.claude/CLAUDE.md`
     already says;
   - repeats a rule stated elsewhere in the skill or in another skill;
   - explains history, motivation, or examples the agent does not act on.
     Rewrite every "never X" as the target behaviour, keeping a prohibition only
     as a hard guardrail beside its positive form. Swap a repeated phrase for
     one familiar word (_red_, _tight_, _seam_). Keep the gotchas the code
     cannot tell you.
7. **Check it.** Frontmatter parses; every file and skill it names exists
   (`ls`); the body is under 60 lines unless a template needs more. Read it once
   as a fresh agent with only the argument: every move is doable without
   guessing. For an update, show old vs new line counts and map each removed
   instruction to a reason (no-op, duplicate, stale, moved to a sibling file);
   anything that changes behaviour goes back in. To test, run the skill once on
   a real input, not skill-creator's subagent-heavy eval loop, unless the user
   asks for one; a file you wrote by hand in the session is a sample, not a
   test, so say which it was.

Reply with the skill path, the frontmatter, line counts (old to new for an
update), and any decision the user should confirm. Write in plain, direct
sentences in the user's words for the domain. You write the skill folder (plus
the matching lines in skills that read its output, and the skill list in
`.claude/CLAUDE.md`), directly in the main checkout's `.claude/` (a worktree
only when the user asks for one), and nothing gets committed. Note the change in
`.claude/skills/skill-generator/CHANGELOG.md`. Leave synced skills
(`~/.claude/skills/synced/`) alone: a sync overwrites them, so lessons go into
skills this repo owns.
