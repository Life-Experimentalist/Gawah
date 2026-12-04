// The browser's socket, clock, microphone and speaker. Nothing here touches the browser until it
// is called.

import type { VoiceAudio, VoiceClock, VoiceSocket } from './types.ts';

const PLAYBACK_RATE = 24_000;

/** Runs on the audio thread and hands over the microphone in 40 ms pieces. */
const WORKLET = `
class GawahMic extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(Math.round(sampleRate * 0.04)); this.used = 0; }
  process(inputs) {
    for (const value of inputs[0]?.[0] ?? []) {
      this.piece[this.used++] = value;
      if (this.used === this.piece.length) { this.port.postMessage(this.piece.slice()); this.used = 0; }
    }
    return true;
  }
}
registerProcessor('gawah-mic', GawahMic);
`;

export const browserClock: VoiceClock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function browserSocket(url: string): VoiceSocket {
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  return socket as unknown as VoiceSocket;
}

export function browserAudio(): VoiceAudio {
  const context = new AudioContext();
  // Asked for during the tap as well, which some phones insist on.
  void context.resume().catch(() => {});
  const playing = new Set<AudioBufferSourceNode>();
  let stream: MediaStream | undefined;
  let nextAt = 0;
  let closed = false;
  let ran = (): void => {};

  const releaseMic = (): void => stream?.getTracks().forEach((track) => track.stop());

  function flush(): void {
    for (const source of playing) {
      source.onended = null;
      source.stop();
    }
    playing.clear();
    nextAt = 0;
  }

  return {
    async open({ frame, idle }) {
      ran = idle;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      // Stopped while the browser was still asking for the microphone.
      if (closed) return releaseMic();
      await context.resume();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      try {
        await context.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (closed) return;
      const mic = new AudioWorkletNode(context, 'gawah-mic');
      mic.port.onmessage = (event: MessageEvent<Float32Array>) => frame(event.data, context.sampleRate);
      // Some browsers only run a node that leads to the output, so it does, silently.
      const mute = context.createGain();
      mute.gain.value = 0;
      context.createMediaStreamSource(stream).connect(mic).connect(mute).connect(context.destination);
    },

    play(pcm) {
      if (closed || !pcm.length) return;
      const buffer = context.createBuffer(1, pcm.length, PLAYBACK_RATE);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 0x8000;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const at = Math.max(context.currentTime, nextAt);
      source.start(at);
      nextAt = at + buffer.duration;
      playing.add(source);
      source.onended = () => {
        playing.delete(source);
        if (!playing.size) ran();
      };
    },

    flush,

    close() {
      if (closed) return;
      closed = true;
      flush();
      releaseMic();
      void context.close();
    },
  };
}
