// The voice relay for the Vertex backend: the phone connects here with a short-lived ticket, and
// this server holds the Vertex Live socket with the service account's token, which never leaves it.

import { defineWebSocketHandler } from 'nitro';
import type { Message, Peer } from 'crossws';
import { createMetadataToken } from '../adapters/google/auth.ts';
import { verifyRelayTicket } from '../ai/vertex-live.ts';
import { readConfig } from './config.ts';

/** More than a call's setup and a few seconds of audio means something is wrong. */
const MAX_QUEUED = 200;

interface Link {
  upstream?: WebSocket;
  queue: string[];
  ended: boolean;
}

const links = new WeakMap<Peer, Link>();
const accessToken = createMetadataToken();

const endpoint = (location: string): string =>
  `wss://${location === 'global' ? '' : `${location}-`}aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1beta1.LlmBidiService/BidiGenerateContent`;

/** Close codes a peer may send: 1000, or 3000 to 4999. */
const sendable = (code: number | undefined): number => (code === 1000 || (code !== undefined && code >= 3000 && code <= 4999) ? code : 1011);

function end(peer: Peer, code: number, reason: string): void {
  const link = links.get(peer);
  if (link) {
    link.ended = true;
    link.queue = [];
    if (link.upstream && link.upstream.readyState < WebSocket.CLOSING) link.upstream.close(sendable(code), reason.slice(0, 120));
    links.delete(peer);
  }
  try {
    peer.close(sendable(code), reason.slice(0, 120));
  } catch {
    // Already closed.
  }
}

export default defineWebSocketHandler(async (event) => {
  const config = readConfig(process.env);
  const secret = config.liveRelaySecret;
  if (config.ai !== 'gemini' || config.gemini.backend !== 'vertex' || !secret) {
    return { upgrade() { throw new Response('Voice relay is not enabled', { status: 404 }); } };
  }
  const ticket = event.url.searchParams.get('ticket') ?? '';
  if (!(await verifyRelayTicket(ticket, secret))) {
    return { upgrade() { throw new Response('Unauthorized', { status: 401 }); } };
  }
  const url = endpoint(config.gemini.liveLocation ?? config.gemini.location ?? 'global');

  return {
    async open(peer: Peer) {
      const link: Link = { queue: [], ended: false };
      links.set(peer, link);
      let token: string;
      try {
        token = await accessToken();
      } catch {
        return end(peer, 1011, 'Voice relay could not authenticate');
      }
      if (link.ended) return;
      // Node's WebSocket (undici) takes headers; the DOM typings do not know that.
      const init = { headers: { authorization: `Bearer ${token}` } } as unknown as string[];
      const upstream = new WebSocket(url, init);
      upstream.binaryType = 'arraybuffer';
      link.upstream = upstream;
      upstream.addEventListener('open', () => {
        if (link.ended) return upstream.close(1000);
        for (const text of link.queue) upstream.send(text);
        link.queue = [];
      });
      upstream.addEventListener('message', (message) => {
        if (!link.ended) peer.send(message.data);
      });
      upstream.addEventListener('close', (close) => {
        if (!link.ended) end(peer, close.code, close.reason || 'Voice model disconnected');
      });
      upstream.addEventListener('error', () => {
        if (!link.ended) end(peer, 1011, 'Voice model connection failed');
      });
    },
    message(peer: Peer, message: Message) {
      const link = links.get(peer);
      if (!link || link.ended) return;
      const text = message.text();
      if (link.upstream?.readyState === WebSocket.OPEN) return link.upstream.send(text);
      if (link.queue.length >= MAX_QUEUED) return end(peer, 1011, 'Voice model took too long to connect');
      link.queue.push(text);
    },
    close(peer: Peer) {
      const link = links.get(peer);
      if (!link) return;
      link.ended = true;
      links.delete(peer);
      if (link.upstream && link.upstream.readyState < WebSocket.CLOSING) link.upstream.close(1000);
    },
    error(peer: Peer) {
      end(peer, 1011, 'Voice relay error');
    },
  };
});
