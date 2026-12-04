// Storage on Google Cloud: Firestore for the data, Cloud Storage for the audio.

import type { Notifier } from '../../core/ports.ts';
import type { Store } from '../memory.ts';
import { createMetadataToken } from './auth.ts';
import { createFirestore } from './firestore.ts';
import { createCall } from './rest.ts';
import { createStorage } from './storage.ts';

export { createMetadataToken } from './auth.ts';

export interface GoogleStoreOptions {
  project: string;
  bucket: string;
  /** Firestore database id. */
  database?: string;
  fetch?: typeof fetch;
  /** Default: the service account token from the metadata server. */
  getAccessToken?: () => Promise<string>;
  /** "host:port" of a local Firestore emulator (FIRESTORE_EMULATOR_HOST). Audio still goes to Cloud Storage. */
  emulatorHost?: string;
}

// Does nothing: the page polls. Push through Firebase Cloud Messaging is not built.
const notifier: Notifier = { async notify() {} };

export function createGoogleStore(options: GoogleStoreOptions): Store {
  const { project, bucket, database = '(default)', emulatorHost } = options;
  if (!project || !bucket) throw new Error('createGoogleStore needs a project and a bucket');
  const send = options.fetch ?? fetch;
  const getAccessToken = options.getAccessToken ?? createMetadataToken({ fetch: send });
  const call = createCall({ fetch: send, getAccessToken });
  // The emulator accepts the token "owner" and needs no Google account.
  const firestoreCall = emulatorHost ? createCall({ fetch: send, getAccessToken: async () => 'owner' }) : call;
  return {
    ...createFirestore({ project, database, emulatorHost, call: firestoreCall }),
    blobs: createStorage({ bucket, call }),
    notifier,
  };
}
