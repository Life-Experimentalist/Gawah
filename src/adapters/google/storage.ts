// Audio clips in a Cloud Storage bucket, over the JSON API.

import type { BlobStore } from '../../core/ports.ts';
import { googleError } from './rest.ts';
import type { Call } from './rest.ts';

export function createStorage({ bucket, call }: { bucket: string; call: Call }): BlobStore {
  const objects = `b/${encodeURIComponent(bucket)}/o`;
  return {
    async put(key, bytes, mime) {
      // ifGenerationMatch=0 writes only when there is no such object yet.
      const response = await call(
        `https://storage.googleapis.com/upload/storage/v1/${objects}?uploadType=media&name=${encodeURIComponent(key)}&ifGenerationMatch=0`,
        { method: 'POST', headers: { 'content-type': mime }, body: new Uint8Array(bytes) },
      );
      // Keys are content hashes, so "already there" (412) means the same bytes are already stored.
      if (!response.ok && response.status !== 412) throw await googleError('Storing audio', response);
    },
    async get(key) {
      const response = await call(`https://storage.googleapis.com/storage/v1/${objects}/${encodeURIComponent(key)}?alt=media`);
      if (response.status === 404) return null;
      if (!response.ok) throw await googleError('Reading audio', response);
      return { bytes: new Uint8Array(await response.arrayBuffer()), mime: response.headers.get('content-type') ?? 'application/octet-stream' };
    },
  };
}
