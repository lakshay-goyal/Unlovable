// Writes files as a Bolt XML artifact, the same shape the model produces.
// Used to replay stored revisions to clients that expect Bolt XML;
// `parseBoltArtifactXml` reads the output back into the same files.

// Writes files as a Bolt XML artifact, the same shape the model produces.
// Used to replay stored revisions to clients that expect Bolt XML;
// `parseBoltArtifactXml` reads the output back into the same files.
// Writes files as a Bolt XML artifact, the same shape the model produces.
// Used to replay stored revisions to clients that expect Bolt XML;
// `parseBoltArtifactXml` reads the output back into the same files.
// Writes files as a Bolt XML artifact, the same shape the model produces.
// Used to replay stored revisions to clients that expect Bolt XML;
// `parseBoltArtifactXml` reads the output back into the same files.
import { escapeTextForCdata } from '../shared/cdata';
import { escapeXmlAttributeValue } from '../shared/xml-scanner';

/** Serializes files into one `<boltArtifact>` with one file action per file. */
export function serializeFilesAsBoltArtifactXml(input: {
  artifactId: string;
  title: string;
  files: { path: string; content: string }[];
}): string {
  const lines: string[] = [];
  lines.push(
    `<boltArtifact id="${escapeXmlAttributeValue(input.artifactId)}" title="${escapeXmlAttributeValue(input.title)}">`
  );
  for (const file of input.files) {
    // The newline after `<![CDATA[` is the one leading newline the parser drops.
    lines.push(
      `<boltAction type="file" filePath="${escapeXmlAttributeValue(file.path)}"><![CDATA[\n${escapeTextForCdata(file.content)}]]></boltAction>`
    );
  }
  lines.push('</boltArtifact>');
  return `${lines.join('\n')}\n`;
}
