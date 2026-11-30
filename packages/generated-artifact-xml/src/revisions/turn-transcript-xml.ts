// The turn transcript document: what the user asked, what the model saw and
// answered, and what happened to each edit. Stored next to the revision so a
// turn can be inspected or replayed later. Every free text sits in escaped CDATA.

// The turn transcript document: what the user asked, what the model saw and
// answered, and what happened to each edit. Stored next to the revision so a
// turn can be inspected or replayed later. Every free text sits in escaped CDATA.
// The turn transcript document: what the user asked, what the model saw and
// answered, and what happened to each edit. Stored next to the revision so a
// turn can be inspected or replayed later. Every free text sits in escaped CDATA.
// The turn transcript document: what the user asked, what the model saw and
// answered, and what happened to each edit. Stored next to the revision so a
// turn can be inspected or replayed later. Every free text sits in escaped CDATA.
import { escapeTextForCdata } from '../shared/cdata';
import { escapeXmlAttributeValue } from '../shared/xml-scanner';

import type { TurnTranscriptXmlInput } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

// Wraps free text in a CDATA section that stays valid even when the text contains `]]>`.
function wrapInCdata(text: string): string {
  return `<![CDATA[${escapeTextForCdata(text)}]]>`;
}

/** Writes one turn as the transcript XML document. */
export function serializeTurnTranscriptXml(input: TurnTranscriptXmlInput): string {
  const turnAttributes =
    `id="${escapeXmlAttributeValue(input.turnId)}" ` +
    `thread="${escapeXmlAttributeValue(input.threadId)}" ` +
    `kind="${escapeXmlAttributeValue(input.kind)}" ` +
    `base="${escapeXmlAttributeValue(input.baseRevisionId ?? '')}" ` +
    `result="${escapeXmlAttributeValue(input.resultRevisionId ?? '')}"`;
  const assistantAttributes =
    `model="${escapeXmlAttributeValue(input.model ?? '')}" ` +
    `promptVersion="${escapeXmlAttributeValue(input.promptVersion ?? '')}"`;

  const lines: string[] = [
    `<turn ${turnAttributes}>`,
    `  <user>${wrapInCdata(input.userMessage)}</user>`,
    `  <context files="${escapeXmlAttributeValue(input.contextFilePaths.join(','))}"/>`,
    `  <assistant ${assistantAttributes}>`,
    `    <summary>${wrapInCdata(input.summary ?? '')}</summary>`,
    `    <output>${wrapInCdata(input.rawModelOutput)}</output>`,
    '  </assistant>',
    '  <outcomes>',
  ];
  for (const outcome of input.editOutcomes) {
    lines.push(
      `    <outcome path="${escapeXmlAttributeValue(outcome.path)}" status="${outcome.status}">${wrapInCdata(outcome.detail)}</outcome>`
    );
  }
  lines.push('  </outcomes>', '</turn>');
  return `${lines.join('\n')}\n`;
}
