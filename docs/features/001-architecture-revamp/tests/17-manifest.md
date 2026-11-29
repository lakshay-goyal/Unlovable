# Spec 17 test manifest

All red at tdd: 0 pass / 33 fail. After execute:
`bun test apps/web/features/playground/utils` → 33 pass / 0 fail.

- TP01 · R3, E3 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP01 (4 tests:
  started+completed, duplicate started, null summary, no mutation) · green
- TP02 · R3 · apps/web/features/playground/utils/project-turn-chat.test.ts::TP02
  (failed message; llm_delta same array) · green
- TP03 · R2, E2 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP03 (409; other
  statuses) · green
- TP04 · R1 · apps/web/features/playground/utils/project-turn-chat.test.ts::TP04
  a submission shows the user message then "Working on your change…" · green
- TP05 · R6, E6 ·
  apps/web/features/playground/utils/preview-presence.test.ts::TP05 (hidden;
  never sent; 29 s vs 30 s) · green
- TP06 · R6, E7 ·
  apps/web/features/playground/utils/preview-presence.test.ts::TP06 (null;
  floor; above floor) · green
- TP07 · R3, R4, R5, R7, E4, E8 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP07 (backend
  mode x2; parse x2) · green
- TP08 · R3, E4 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP08 stream data
  %s … ignored as null (6 cases) · green
- TP09 · R6, E7 ·
  apps/web/features/playground/utils/preview-presence.test.ts::TP09
  (missing/NaN/string → default; 0/-1 → floor) · green
- TP10 · R6 · apps/web/features/playground/utils/preview-presence.test.ts::TP10
  clock moved back sends heartbeat · green
- TP11 · R3 · apps/web/features/playground/utils/project-turn-chat.test.ts::TP11
  blank summary says ready (2 cases) · green
- TP12 · R3, E3 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP12 redelivered
  turn_failed shows one message · green
- TP13 · R7, E8 ·
  apps/web/features/playground/utils/project-turn-chat.test.ts::TP13 empty or
  undefined projectId is legacy · green
- TP14 · R2 · apps/web/features/playground/utils/project-turn-chat.test.ts::TP14
  network error / 401 / 4090 try again · green
