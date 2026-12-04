// Sample arithmetic: resampling, PCM16, WAV and base64. No browser objects here.

export const MIC_RATE = 16_000;

/**
 * Keeps its place between chunks, so frame boundaries add no drift. Each output sample is the
 * average of the stretch of input it covers.
 */
export function createResampler(from: number, to: number): (input: Float32Array) => Float32Array {
  if (from === to) return (input) => input;
  const step = from / to;
  let sum = 0;
  let filled = 0;
  return (input) => {
    const out: number[] = [];
    for (const value of input) {
      let left = 1;
      while (left > 1e-9) {
        const take = Math.min(left, step - filled);
        sum += value * take;
        filled += take;
        left -= take;
        if (filled >= step - 1e-9) {
          out.push(sum / step);
          sum = 0;
          filled = 0;
        }
      }
    }
    return Float32Array.from(out);
  };
}

export function toPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    out[i] = Math.round(v < 0 ? v * 0x8000 : v * 0x7fff);
  }
  return out;
}

/** Root mean square, 0 to 1. */
export function loudness(pcm: Int16Array): number {
  if (!pcm.length) return 0;
  let sum = 0;
  for (const v of pcm) sum += v * v;
  return Math.sqrt(sum / pcm.length) / 0x8000;
}

/** PCM16 is little endian on the wire and in WAV. */
export function pcmBytes(pcm: Int16Array): Uint8Array {
  const out = new Uint8Array(pcm.length * 2);
  const view = new DataView(out.buffer);
  pcm.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
}

export function pcmFromBytes(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Int16Array(bytes.byteLength >> 1);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** A mono PCM16 WAV file. */
export function wavFile(pcm: Int16Array, rate = MIC_RATE): Uint8Array {
  const data = pcmBytes(pcm);
  const out = new Uint8Array(44 + data.length);
  const view = new DataView(out.buffer);
  const tag = (at: number, text: string) => { for (let i = 0; i < 4; i++) out[at + i] = text.charCodeAt(i); };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + data.length, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}
