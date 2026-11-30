/**
 * Joins raw network bytes into complete Server-Sent Event lines. One streaming TextDecoder keeps
 * UTF-8 characters that are split across chunks intact; the last partial line waits in a buffer.
 */
export class ServerSentEventLineReader {
  private readonly textDecoder = new TextDecoder();
  private bufferedText = '';

  /** Feed raw bytes; returns every complete line (without the trailing \n or \r\n). */
  pushBytes(bytes: Uint8Array): string[] {
    this.bufferedText += this.textDecoder.decode(bytes, { stream: true });
    const pieces = this.bufferedText.split('\n');
    this.bufferedText = pieces.pop() ?? '';
    return pieces.map((piece) => this.stripTrailingCarriageReturn(piece));
  }

  /** Call once at the end; returns the last partial line if any. */
  finish(): string[] {
    this.bufferedText += this.textDecoder.decode();
    const lastLine = this.stripTrailingCarriageReturn(this.bufferedText);
    this.bufferedText = '';
    return lastLine === '' ? [] : [lastLine];
  }

  private stripTrailingCarriageReturn(line: string): string {
    return line.endsWith('\r') ? line.slice(0, -1) : line;
  }
}
