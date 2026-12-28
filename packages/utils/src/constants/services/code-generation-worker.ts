export const PROJECT_CHANGED_MESSAGE = 'The project changed while this request was waiting.';
export const NO_CHANGE_PROPOSED_MESSAGE = 'The model did not propose any change.';
export const EDITS_CHANGED_NOTHING_MESSAGE = 'The proposed edits did not change any file.';
export const REPAIR_ERROR_TEXT_MAX_CHARACTERS = 6_000;
export const HISTORY_MESSAGE_MAX_CHARACTERS = 300;
export const MAXIMUM_SINGLE_EDITABLE_FILE_CHARACTERS = 40_000;
export const MINIMUM_MESSAGE_WORD_LENGTH = 3;
export const MINIMUM_BASENAME_MENTION_LENGTH = 4;
export const AUTOMATIC_REPAIR_USER_MESSAGE = 'Automatic repair: the preview failed to start.';
export const KILL_COMMAND_TIMEOUT_MS = 30_000;
export const STDERR_STAGE_LOG_MAX_CHARACTERS = 1_000;
/** The first request to a Next.js dev server waits for the page to compile. */
export const PROBE_REQUEST_MAX_SECONDS = 30;
export const PROBE_SLEEP_SECONDS = 2;
export const PROBE_DEADLINE_MARGIN_SECONDS = 40;
export const APP_CHECK_TIMEOUT_MS = 60_000;
/** Exit codes of a check that was stopped, so it says nothing about the app: timeout, SIGKILL. */
export const APP_CHECK_INCONCLUSIVE_EXIT_CODES = [124, 137];
export const E2B_REQUEST_TIMEOUT_MS = 120_000;
export const LEGACY_READY_MESSAGE = 'Generated app preview is ready.';
export const STOPPED_MESSAGE = 'The preview was stopped.';
export const STALE_SESSION_MESSAGE = 'The previous preview attempt did not finish.';
export const NO_RESPONSE_MESSAGE = 'The preview server did not respond.';
export const UP_WITH_ERRORS_MESSAGE =
  'Preview started with runtime errors; open it to see the in-app error overlay.';
export const SESSION_ERROR_MAX_CHARACTERS = 2_000;
export const LEGACY_SANDBOX_REQUEST_TIMEOUT_MS = 30_000;
export const PREVIEW_UNSUPPORTED_MESSAGE =
  'Preview is only available for React and Next.js projects.';
export const NO_FILES_MESSAGE = 'The model finished without writing any files.';
/** User-facing failure messages; the raw provider or queue error is only logged. */
export const MODEL_PROVIDER_FAILED_MESSAGE =
  'The AI model ran into a problem while writing your app. Please try again in a moment.';
export const CODEGEN_DEAD_LETTER_MESSAGE =
  'This build failed after several attempts and was stopped. Please try again.';
export const PREVIEW_DEAD_LETTER_MESSAGE =
  "The preview couldn't start after several attempts. Please try again.";
export const OPENROUTER_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const PROVIDER_ERROR_BODY_PREVIEW_CHARACTERS = 500;
export const DEFAULT_LEDGER_TIMEOUT_MS = 2_000;
export const DEFAULT_PROVIDER_ERROR_MESSAGE = 'The model provider returned an error.';
export const DEFAULT_FALLBACK_CALL_TEMPERATURE = 0;
export const MAXIMUM_FILES_WITH_FALLBACK_CALLS = 5;
export const TOP_FILES_FOR_NEIGHBOUR_BONUS = 3;
export const FOCUS_PATH_SCORE = 100;
export const IMPORT_NEIGHBOUR_SCORE = 15;
export const ENTRY_FILE_SCORE = 10;
export const SHARED_WORD_SCORE_CAP = 40;
export const SHARED_WORD_SCORE = 5;
export const PATH_MENTION_SCORE = 50;
export const COMMAND_ABORTED_EXIT_CODE = 124;
export const MAXIMUM_MALFORMED_LINES_PER_STREAM = 20;

/** The only message a sandbox control 500 sends; the cause is logged, not returned. */
export const SANDBOX_CONTROL_FAILED_MESSAGE = 'Sandbox control failed.';
