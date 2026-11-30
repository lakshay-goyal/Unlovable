import { describe, expect, test } from 'bun:test';
import { ServerSentEventLineReader } from 'code-generation-worker/src/features/llm/streaming/sse-line-reader.ts';

const textEncoder = new TextEncoder();

describe('ServerSentEventLineReader', () => {
  // TP01 (R4, E1)
  test('TP01 a two-byte character split across network chunks comes out as one correct line', () => {
    const bytes = textEncoder.encode('data: {"a":"é"}\n');
    const firstByteOfAccent = bytes.indexOf(0xc3);
    const reader = new ServerSentEventLineReader();

    const linesAfterFirstChunk = reader.pushBytes(bytes.slice(0, firstByteOfAccent + 1));
    const linesAfterSecondChunk = reader.pushBytes(bytes.slice(firstByteOfAccent + 1));

    expect(linesAfterFirstChunk).toEqual([]);
    expect(linesAfterSecondChunk).toEqual(['data: {"a":"é"}']);
  });

  // TP01 (R4, E1)
  test('TP01 a four-byte emoji split into three chunks is decoded once, correctly', () => {
    const bytes = textEncoder.encode('data: 😀 done\n');
    const emojiStart = 'data: '.length;
    const reader = new ServerSentEventLineReader();

    const lines = [
      ...reader.pushBytes(bytes.slice(0, emojiStart + 1)),
      ...reader.pushBytes(bytes.slice(emojiStart + 1, emojiStart + 3)),
      ...reader.pushBytes(bytes.slice(emojiStart + 3)),
    ];

    expect(lines).toEqual(['data: 😀 done']);
  });

  // TP02 (R4, E2)
  test('TP02 a line split across three chunks with a CRLF ending is one line without the carriage return', () => {
    const reader = new ServerSentEventLineReader();

    const lines = [
      ...reader.pushBytes(textEncoder.encode('data: {"choi')),
      ...reader.pushBytes(textEncoder.encode('ces":[{"delta"')),
      ...reader.pushBytes(textEncoder.encode(':{}}]}\r\n')),
    ];

    expect(lines).toEqual(['data: {"choices":[{"delta":{}}]}']);
  });

  // TP02 (R4)
  test('TP02 several lines in one chunk come out in order, blank separator lines included', () => {
    const reader = new ServerSentEventLineReader();

    const lines = reader.pushBytes(textEncoder.encode(': keep-alive\n\ndata: one\n\ndata: tw'));

    expect(lines).toEqual([': keep-alive', '', 'data: one', '']);
  });

  // TP02 (R4)
  test('TP02 finish returns the trailing partial line, and nothing when the buffer is empty', () => {
    const readerWithTail = new ServerSentEventLineReader();
    readerWithTail.pushBytes(textEncoder.encode('data: first\ndata: tail'));

    const emptyReader = new ServerSentEventLineReader();
    emptyReader.pushBytes(textEncoder.encode('data: complete\n'));

    expect(readerWithTail.finish()).toEqual(['data: tail']);
    expect(emptyReader.finish()).toEqual([]);
  });
});
