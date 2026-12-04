import { isValidElement, type ReactNode } from 'react';

import type { PlanOutlineItem } from '@repo/shared-types/web/features/plan/utils/plan-outline';

/** Anchor id for a heading: lower-case words joined by hyphens, punctuation dropped. */
export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/[\s-]+/g, '-');
}

/** Plain text of rendered markdown children, so a heading renderer can derive its anchor id. */
export function getHeadingText(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }

  if (Array.isArray(children)) {
    return children.map((child: ReactNode) => getHeadingText(child)).join('');
  }

  if (isValidElement<{ children?: ReactNode }>(children)) {
    return getHeadingText(children.props.children);
  }

  return '';
}

/** Inline markdown reduced to the text react-markdown renders for it. */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`|~~)/g, '')
    .replace(/\s+#+\s*$/, '')
    .trim();
}

/**
 * The `##` sections of a design plan, in document order, for the outline rail.
 * Headings inside fenced code blocks are ignored; the ids match the ones the
 * markdown renderer gives each `h2`.
 */
export function extractPlanOutline(markdown: string): PlanOutlineItem[] {
  const outline: PlanOutlineItem[] = [];
  let fence: string | null = null;

  for (const line of markdown.split('\n')) {
    const fenceMatch = /^\s*(```|~~~)/.exec(line);

    if (fenceMatch) {
      const marker = fenceMatch[1] ?? null;
      fence = fence === null ? marker : fence === marker ? null : fence;
      continue;
    }

    if (fence !== null) {
      continue;
    }

    const headingMatch = /^ {0,3}##\s+(.+)$/.exec(line);
    const title = headingMatch?.[1] ? stripInlineMarkdown(headingMatch[1]) : '';
    const id = slugifyHeading(title);

    if (title && id) {
      outline.push({ id, title });
    }
  }

  return outline;
}
