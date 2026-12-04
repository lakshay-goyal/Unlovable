import type { PromptDiffSegment } from '@repo/shared-types/web/features/plan/utils/prompt-diff';

/** Above this many word pairs the diff is skipped and the refinement shown as wholly added. */
const MAX_DIFF_CELLS = 250_000;

function toWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Case and surrounding punctuation are ignored, so "recap" matches "recap.". */
function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

function pushSegment(segments: PromptDiffSegment[], kind: PromptDiffSegment['kind'], word: string) {
  const last = segments.at(-1);

  if (last?.kind === kind) {
    last.text = `${last.text} ${word}`;
    return;
  }

  segments.push({ kind, text: word });
}

/**
 * Word-level diff from the user's prompt to the refined prompt: the refined
 * text in order, with each run marked as kept, added, or removed from the
 * original. Uses a longest-common-subsequence table over normalized words.
 */
export function diffPromptWords(original: string, refined: string): PromptDiffSegment[] {
  const from = toWords(original);
  const to = toWords(refined);
  const segments: PromptDiffSegment[] = [];

  if (to.length === 0) {
    return segments;
  }

  if ((from.length + 1) * (to.length + 1) > MAX_DIFF_CELLS) {
    return [{ kind: 'added', text: to.join(' ') }];
  }

  const fromKeys = from.map(normalizeWord);
  const toKeys = to.map(normalizeWord);
  const width = to.length + 1;
  const lengths = new Uint32Array((from.length + 1) * width);

  for (let i = from.length - 1; i >= 0; i -= 1) {
    for (let j = to.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        fromKeys[i] === toKeys[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0);
    }
  }

  let i = 0;
  let j = 0;

  while (i < from.length || j < to.length) {
    const fromWord = from[i];
    const toWord = to[j];

    if (fromWord !== undefined && toWord !== undefined && fromKeys[i] === toKeys[j]) {
      pushSegment(segments, 'same', toWord);
      i += 1;
      j += 1;
    } else if (
      toWord !== undefined &&
      (fromWord === undefined ||
        (lengths[i * width + j + 1] ?? 0) >= (lengths[(i + 1) * width + j] ?? 0))
    ) {
      pushSegment(segments, 'added', toWord);
      j += 1;
    } else if (fromWord !== undefined) {
      pushSegment(segments, 'removed', fromWord);
      i += 1;
    }
  }

  return mergeShortGaps(segments);
}

/**
 * A single kept word squeezed between two added runs ("plan [for] a") reads as
 * noise when highlighted apart, so it joins the surrounding added run.
 */
function mergeShortGaps(segments: PromptDiffSegment[]): PromptDiffSegment[] {
  const merged: PromptDiffSegment[] = [];

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const previous = merged.at(-1);
    const next = segments[index + 1];

    if (!segment) {
      continue;
    }

    const isShortGap =
      segment.kind === 'same' &&
      !segment.text.includes(' ') &&
      previous?.kind === 'added' &&
      next?.kind === 'added';

    if (isShortGap && next) {
      previous.text = `${previous.text} ${segment.text} ${next.text}`;
      index += 1;
      continue;
    }

    if (previous && previous.kind === segment.kind) {
      previous.text = `${previous.text} ${segment.text}`;
      continue;
    }

    merged.push({ ...segment });
  }

  return merged;
}

/** How many words the refinement added to the user's prompt. */
export function countAddedWords(segments: PromptDiffSegment[]): number {
  return segments
    .filter((segment) => segment.kind === 'added')
    .reduce((total, segment) => total + toWords(segment.text).length, 0);
}
