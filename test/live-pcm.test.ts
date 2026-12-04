import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResampler, fromBase64, loudness, pcmBytes, pcmFromBytes, toBase64, toPcm16, wavFile } from '../src/client/live/pcm.ts';
import { createTurnBuffer, MAX_TURN } from '../src/client/live/turns.ts';

const tone = (ms: number, level = 3000): Int16Array => new Int16Array(ms * 16).fill(level);
const quiet = (ms: number): Int16Array => new Int16Array(ms * 16);

test('a WAV file carries a mono PCM16 header and little endian samples', () => {
  const file = wavFile(Int16Array.from([1, -2, 300]));
  const view = new DataView(file.buffer);
  assert.equal(new TextDecoder().decode(file.subarray(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(file.subarray(8, 16)), 'WAVEfmt ');
  assert.equal(view.getUint32(4, true), file.length - 8);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 6);
  assert.deepEqual([...pcmFromBytes(file.subarray(44))], [1, -2, 300]);
});

test('resampling to 16 kHz gives the same result however the input is cut up', () => {
  for (const rate of [48000, 44100]) {
    const input = Float32Array.from({ length: rate }, (_, i) => Math.sin(i / 20) / 2);
    const whole = createResampler(rate, 16000)(input);
    const pieces = createResampler(rate, 16000);
    const joined: number[] = [];
    for (let at = 0; at < input.length; at += 128) joined.push(...pieces(input.subarray(at, at + 128)));
    assert.ok(Math.abs(whole.length - 16000) <= 1, `${rate}: ${whole.length}`);
    assert.deepEqual(joined, [...whole]);
  }
});

test('a 16 kHz microphone is passed through untouched', () => {
  const input = Float32Array.from([0.5, -0.5]);
  assert.equal(createResampler(16000, 16000)(input), input);
});

test('samples clip to the PCM16 range and survive base64', () => {
  const pcm = toPcm16(Float32Array.from([2, -2, 0]));
  assert.deepEqual([...pcm], [32767, -32768, 0]);
  const long = Int16Array.from({ length: 50000 }, (_, i) => (i % 2000) - 1000);
  assert.deepEqual(pcmFromBytes(fromBase64(toBase64(pcmBytes(long)))), long);
  assert.equal(loudness(quiet(10)), 0);
  assert.ok(loudness(tone(10)) > 0.05);
});

test('a turn keeps a little silence around the speech and drops the rest', () => {
  const buffer = createTurnBuffer();
  assert.equal(buffer.push(quiet(2000)), false);
  assert.equal(buffer.push(quiet(1000)), false);
  assert.equal(buffer.push(tone(500)), true);
  buffer.push(quiet(2000));
  assert.equal(buffer.spoke, true);
  // The quiet frame just before the speech supplies the lead in; the cut is by sample, not frame.
  assert.equal(buffer.take().length, (300 + 500 + 300) * 16);
  assert.equal(buffer.spoke, false);
  assert.equal(buffer.take().length, 0);
});

test('a click is not a turn, and a long turn is capped well under the server limit', () => {
  const buffer = createTurnBuffer();
  buffer.push(tone(40));
  assert.equal(buffer.spoke, false);
  for (let i = 0; i < 200; i++) buffer.push(tone(1000));
  const audio = buffer.take();
  assert.ok(audio.length <= MAX_TURN);
  assert.ok(wavFile(audio).length < 3 * 1024 * 1024);
});
