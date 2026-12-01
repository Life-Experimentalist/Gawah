// Reading a deal out loud to the second person. Three engines, one call:
//   server   a cloud voice, when the server has a provider (POST /api/tts)
//   offline  Kokoro running in this browser, no network after the first download (English only)
//   browser  the phone's own voice, in whatever languages that phone has
// "auto" uses the server voice when there is one, else the phone's voice.
import { blobCall } from './device.js';
import { ALL_LANGUAGES } from '../../src/langs.js';

const bcp = (lang) => ALL_LANGUAGES[lang]?.bcp47 ?? 'en-IN';

function pickVoice(lang) {
  const list = speechSynthesis.getVoices();
  return list.find((v) => v.lang === bcp(lang)) ?? list.find((v) => v.lang.startsWith(lang)) ?? null;
}

/** Returns { stop, done } where done resolves when speech ends. */
export function speak({ text, lang, engine = 'auto', me, providers }) {
  let stopped = false;
  let stopper = () => {};
  const done = (async () => {
    let use = engine;
    if (use === 'auto') use = providers?.tts?.length ? 'server' : 'browser';
    if (use === 'offline' && lang !== 'en') use = 'browser'; // the offline voice is English only
    if (use === 'server') {
      try {
        const url = URL.createObjectURL(await blobCall('POST', '/api/tts', { text, lang }, me));
        const a = new Audio(url);
        stopper = () => a.pause();
        await a.play();
        await new Promise((r) => { a.onended = r; a.onerror = r; });
        return 'server';
      } catch { use = 'browser'; }
    }
    if (use === 'offline') {
      try {
        const { speakOffline } = await import('./offline.js');
        const play = await speakOffline(text);
        stopper = play.stop;
        if (!stopped) await play.done;
        return 'offline';
      } catch { use = 'browser'; }
    }
    if (!('speechSynthesis' in window)) return 'none';
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = bcp(lang);
    u.rate = 0.88;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    stopper = () => speechSynthesis.cancel();
    await new Promise((r) => { u.onend = r; u.onerror = r; speechSynthesis.speak(u); });
    return 'browser';
  })();
  return { done, stop() { stopped = true; stopper(); } };
}
