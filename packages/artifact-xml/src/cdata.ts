// CDATA escaping for every serializer in this package.
//
// A CDATA section ends at the first `]]>`, so text that contains `]]>` must be
// split: `]]>` becomes `]]]]><![CDATA[>` (close after `]]`, reopen, then `>`).
// The scanner in xml-scanner.ts joins those pieces back when reading.

const CDATA_END = ']]>';
const ESCAPED_CDATA_END = ']]]]><![CDATA[>';

/** Makes `text` safe to place between `<![CDATA[` and `]]>`. */
export function escapeTextForCdata(text: string): string {
  return text.replaceAll(CDATA_END, ESCAPED_CDATA_END);
}
