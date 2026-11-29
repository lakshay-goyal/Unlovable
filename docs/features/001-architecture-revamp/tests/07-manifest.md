# Spec 07 · test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-07` · base `347f6ea` ·
snapshot `tests/07-tests.sha` (22 files). Paths are relative to
`apps/code-generation-worker/src/features/edits/`.

TP01 · R5 · context/relevance-scoring.test.ts::TP01 a request naming "hero"
ranks src/components/hero.tsx first because it is mentioned · green · module
relevance-scoring.ts not found TP02 · R5 ·
context/relevance-scoring.test.ts::TP02 meaningful words … / shared words add 5
each up to 40 … / entry-file bonus … · green · module relevance-scoring.ts not
found TP03 · R14 · context/relevance-scoring.test.ts::TP03 a focus path gets the
focus bonus and the files importing it get the neighbour bonus · green · module
relevance-scoring.ts not found TP04 · R5 · context/import-graph.test.ts::TP04
./, ../, index files … / "@/x" resolves from the app root · green · module
import-graph.ts not found TP05 · R5 · context/repo-map.test.ts::TP05 one line
per file, sorted by path, listing exported names · green · module repo-map.ts
not found TP06 · R14 · context/error-path-extraction.test.ts::TP06 Next.js /
Vite / no project file · green · module error-path-extraction.ts not found TP07
· R5 · context/repository-files-context-provider.test.ts::TP07 skips a top file
larger than the budget and lock files … · green · module repo-map/provider not
found TP08 · R5 · context/repository-files-context-provider.test.ts::TP08 no
useful words / Next.js empty request · green · module repo-map/provider not
found TP09 · R4 · context/edit-context-builder.test.ts::TP09 file snippets
become editable files … throwing provider is skipped · green · module
edit-context-builder.ts not found TP10 · R6 · edit-prompts.test.ts::TP10 thread
history lists turns oldest first … 300 characters · green · module
edit-prompts.ts not found TP11 · R1, R14 · edit-prompts.test.ts::TP11 edit
sections order / no extras / repair last 6 000 / "Unknown." · green · module
edit-prompts.ts not found TP12 · R9 · edit-apply-pipeline.test.ts::TP12 an
ambiguous SEARCH is fixed by one self-correct call … (+
edit-prompts.test.ts::TP12 self-correct message) · green · module
edit-apply-pipeline.ts not found TP13 · R9 · edit-apply-pipeline.test.ts::TP13
when self-correct also fails, the file-rewrite call fixes the file · green ·
module edit-apply-pipeline.ts not found TP14 · R10 ·
edit-apply-pipeline.test.ts::TP14 more than five failing files are all failed
without any model call · green · module edit-apply-pipeline.ts not found TP15 ·
R9, R12 · edit-apply-pipeline.test.ts::TP15 creating an existing file becomes a
rewrite … deleting a missing file … · green · module edit-apply-pipeline.ts not
found TP16 · R9, R10 · edit-apply-pipeline.test.ts::TP16 a fallback call that
times out becomes that file’s failure · green · module edit-apply-pipeline.ts
not found TP17 · R1, R11, R13 · edit-job-processor.test.ts::TP17 commits
revision 2 on top of revision 1 … enqueues the preview · green · module
edit-prompts/processor exports missing TP18 · R7, R11, R13 ·
edit-job-processor.test.ts::TP18 publishes turn_started, ordered llm_delta
events … · green · module edit-prompts/processor exports missing TP19 · R5, R6 ·
edit-job-processor.test.ts::TP19 the main request uses the edit purpose, prompt,
model and boundary … · green · module edit-prompts/processor exports missing
TP20 · R1, R2 · edit-job-processor.test.ts::TP20 finished turn skipped / missing
turn PermanentJobFailure / running turn completes with first revision · green ·
module edit-prompts/processor exports missing TP21 · R3 ·
edit-job-processor.test.ts::TP21 a HEAD that moved past the base revision fails
the turn with conflict … · green · module edit-prompts/processor exports missing
TP22 · R8 · edit-job-processor.test.ts::TP22 a reply with no edit fails with
no_changes and publishes parser problems … · green · module
edit-prompts/processor exports missing TP23 · R10 ·
edit-job-processor.test.ts::TP23 one of two files failing after its fallbacks
fails the turn … · green · module edit-prompts/processor exports missing TP24 ·
R12 · edit-job-processor.test.ts::TP24 edits whose REPLACE equals their SEARCH
fail with no_changes … · green · module edit-prompts/processor exports missing
TP25 · R15 · edit-job-processor.test.ts::TP25 model idle/total timeout,
truncated, provider error / commit conflict / unexpected error rethrown · green
· module edit-prompts/processor exports missing TP26 · R13 ·
edit-job-processor.test.ts::TP26 a transcript save failure is not fatal … ·
green · module edit-prompts/processor exports missing TP27 · R16 ·
edit-job-processor.test.ts::TP27 a preview enqueue that throws still completes
the turn · green · module edit-prompts/processor exports missing TP28 · R14 ·
repair-job-processor.test.ts::TP28 a repair puts the file named in the error
first … · green · module edit-prompts/processor exports missing TP29 · R14, R15
· repair-job-processor.test.ts::TP29 a repair whose model call times out …
llm_timeout · green · module edit-prompts/processor exports missing TP30 · R2,
R3 · edit-job-processor.test.ts::TP30 a re-delivered turn whose own commit
already moved HEAD completes … · green · module edit-prompts/processor exports
missing TP31 · R6 · edit-job-processor.test.ts::TP31 history holds exactly turns
3 to 8 / limit 0 "No earlier changes." · green · module edit-prompts/processor
exports missing TP32 · R10 · edit-apply-pipeline.test.ts::TP32 deletes of
missing files do not count / exactly five still get fallbacks · green · module
edit-apply-pipeline.ts not found TP33 · R12, R15 ·
edit-job-processor.test.ts::TP33 a commit that reports an empty revision fails …
no_changes · green · module edit-prompts/processor exports missing TP34 · R11,
R12 · edit-job-processor.test.ts::TP34 only the changed path gets edit_applied ·
green · module edit-prompts/processor exports missing TP35 · R9, R11 ·
edit-job-processor.test.ts::TP35 two edit blocks for one path … (+
edit-apply-pipeline.test.ts::TP35 one self-correct call) · green · module
edit-prompts/processor exports missing TP36 · R7 ·
edit-job-processor.test.ts::TP36 fallback calls publish no llm_delta … · green ·
module edit-prompts/processor exports missing
