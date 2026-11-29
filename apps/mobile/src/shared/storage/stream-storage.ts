import * as SecureStore from 'expo-secure-store';

import type { StreamMetadata } from '@repo/backend-api-client';
import type { StreamKind } from '@repo/shared-types/mobile/shared/storage/stream-storage';

import { getHostFromExpo } from '@/shared/network/backend-url';
import { parseStoredStreamMetadata } from '@/shared/stream/parse-stream-message';

function getStreamKey(kind: StreamKind, jobId: string) {
  return `unlovable.${kind}.stream.${jobId}`;
}

function isLocalhost(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function normalizeStreamUrl(url: string) {
  try {
    const parsedUrl = new URL(url);
    const expoHost = getHostFromExpo();

    if (!expoHost || !isLocalhost(parsedUrl.hostname)) {
      return url;
    }

    parsedUrl.hostname = expoHost;
    return parsedUrl.toString();
  } catch {
    return url;
  }
}

function normalizeStream(stream: StreamMetadata): StreamMetadata {
  return {
    ...stream,
    url: normalizeStreamUrl(stream.url),
  };
}

export async function writeStoredStream(kind: StreamKind, jobId: string, stream: StreamMetadata) {
  const normalizedStream = normalizeStream(stream);

  await SecureStore.setItemAsync(getStreamKey(kind, jobId), JSON.stringify(normalizedStream));
}

export async function readStoredStream(kind: StreamKind, jobId: string) {
  const value = await SecureStore.getItemAsync(getStreamKey(kind, jobId));

  if (!value) {
    return null;
  }

  const storedStream = parseStoredStreamMetadata(value);

  if (!storedStream) {
    await removeStoredStream(kind, jobId);
    return null;
  }

  const stream = normalizeStream(storedStream);
  await SecureStore.setItemAsync(getStreamKey(kind, jobId), JSON.stringify(stream));
  return stream;
}

export async function removeStoredStream(kind: StreamKind, jobId: string) {
  await SecureStore.deleteItemAsync(getStreamKey(kind, jobId));
}
