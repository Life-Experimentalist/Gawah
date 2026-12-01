// Optional cloud providers. Every one is off unless its key is set, and the app works without any.
//
//   speech to text : Wispr Flow (WISPR_API_KEY), then Gemini (GEMINI_API_KEYS)
//   text tasks     : Claude (ANTHROPIC_API_KEY), then Gemini. Translate, summarise, suggest questions.
//   text to speech : Gemini (GEMINI_API_KEYS). The browser's own voice is the default.
//
// Claude's API takes text, images and documents, not audio, so it is never used for speech to text.
//
// What a provider returns is shown to people and labelled. It never decides a term, a conflict, an
// approval or a record: those stay in rules code. Every call takes `fetchImpl` so tests run offline.

import { promptName } from './langs.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(fetchImpl, url, { headers, body, timeoutMs = 25_000 }) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${res.status}`), { status: res.status, detail: json?.error?.message ?? text.slice(0, 200) });
    return json;
  } finally {
    clearTimeout(t);
  }
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
const LANG_NAME = new Proxy({}, { get: (_, l) => (typeof l === 'string' ? promptName(l) : undefined) });

export function makeProviders(config, fetchImpl = fetch) {
  const keys = config.geminiKeys ?? [];
  const mode = (v) => String(v ?? 'auto').toLowerCase();

  // Try each Gemini key in turn when one is out of quota or refused.
  async function gemini(model, body) {
    let last;
    for (const key of keys) {
      try {
        return await post(fetchImpl, `${GEMINI}/${model}:generateContent`, { headers: { 'x-goog-api-key': key }, body });
      } catch (e) {
        last = e;
        if (![401, 403, 429, 500, 503].includes(e.status)) throw e;
        await sleep(50);
      }
    }
    throw last ?? new Error('No Gemini key.');
  }
  // The transcription model is served by the Interactions API. The audio field names are taken from the docs'
  // document example and are not confirmed for audio; any failure falls back to the generateContent path.
  async function geminiInteraction(body) {
    let last;
    for (const key of keys) {
      try {
        return await post(fetchImpl, 'https://generativelanguage.googleapis.com/v1beta/interactions', { headers: { 'x-goog-api-key': key }, body, timeoutMs: 40_000 });
      } catch (e) {
        last = e;
        if (![401, 403, 429, 500, 503].includes(e.status)) throw e;
        await sleep(50);
      }
    }
    throw last ?? new Error('No Gemini key.');
  }
  const interactionText = (r) => (r?.steps ?? []).flatMap((s) => s?.content ?? []).filter((c) => c?.type === 'text').map((c) => c.text ?? '').join('').trim();
  const geminiText = (r) => r?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';

  // ---- speech to text -------------------------------------------------------------------------
  const sttOrder = [];
  if (mode(config.sttProvider) !== 'off') {
    const want = mode(config.sttProvider);
    if (config.wisprApiKey && (want === 'auto' || want === 'wispr')) sttOrder.push('wispr');
    if (keys.length && (want === 'auto' || want === 'gemini')) sttOrder.push('gemini');
  }
  const stt = {
    order: sttOrder,
    get available() { return sttOrder.length > 0; },
    /** wav: Buffer of 16 kHz mono WAV. Returns { text, provider }. */
    async transcribe({ wav, lang = 'hi' }) {
      let last;
      for (const name of sttOrder) {
        try {
          if (name === 'wispr') {
            const r = await post(fetchImpl, 'https://platform-api.wisprflow.ai/api/v1/dash/api', {
              headers: { authorization: `Bearer ${config.wisprApiKey}` },
              body: { audio: wav.toString('base64'), language: [lang] },
              timeoutMs: 40_000,
            });
            if (typeof r?.text === 'string' && r.text.trim()) return { text: r.text.trim(), provider: 'wispr' };
            throw new Error('Wispr returned no text.');
          }
          if (config.geminiTranscribeModel) {
            try {
              // No language hint: the model detects it and follows Hindi-English switching inside a sentence.
              const ir = await geminiInteraction({
                model: `models/${config.geminiTranscribeModel}`,
                input: [{ type: 'audio', data: wav.toString('base64'), mime_type: 'audio/wav' }],
                generation_config: { transcription_config: { language_codes: [] } },
              });
              const t = interactionText(ir);
              if (t) return { text: t, provider: 'gemini', model: config.geminiTranscribeModel };
            } catch { /* fall back to generateContent below */ }
          }
          const r = await gemini(config.geminiSttModel, {
            contents: [{ parts: [
              { text: `Transcribe this audio exactly as spoken. The speaker can use any language, alone or mixed (their screen is set to ${LANG_NAME[lang] ?? lang}, which says nothing about what they speak). Write each language in its own script. Keep numbers as spoken. Output only the transcript, nothing else. If there is no speech, output nothing.` },
              { inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } },
            ] }],
            generationConfig: { temperature: 0 },
          });
          const text = geminiText(r);
          if (text) return { text, provider: 'gemini' };
          throw new Error('Gemini returned no text.');
        } catch (e) {
          last = e;
        }
      }
      throw last ?? new Error('No speech-to-text provider is set up.');
    },
  };

  // ---- text tasks -----------------------------------------------------------------------------
  const llmOrder = [];
  if (mode(config.llmProvider) !== 'off') {
    const want = mode(config.llmProvider);
    if (config.anthropicApiKey && (want === 'auto' || want === 'claude')) llmOrder.push('claude');
    if (keys.length && (want === 'auto' || want === 'gemini')) llmOrder.push('gemini');
  }
  async function complete({ system, user, json = false }) {
    let last;
    for (const name of llmOrder) {
      try {
        if (name === 'claude') {
          const r = await post(fetchImpl, 'https://api.anthropic.com/v1/messages', {
            headers: { 'x-api-key': config.anthropicApiKey, 'anthropic-version': config.anthropicVersion },
            body: { model: config.anthropicModel, max_tokens: 900, temperature: 0, system, messages: [{ role: 'user', content: user }] },
          });
          const text = r?.content?.find((b) => b.type === 'text')?.text?.trim();
          if (text) return { text, provider: 'claude' };
          throw new Error('Claude returned no text.');
        }
        const r = await gemini(config.geminiModel, {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0, ...(json ? { responseMimeType: 'application/json' } : {}) },
        });
        const text = geminiText(r);
        if (text) return { text, provider: 'gemini' };
        throw new Error('Gemini returned no text.');
      } catch (e) {
        last = e;
      }
    }
    throw last ?? new Error('No language-model provider is set up.');
  }
  const llm = {
    order: llmOrder,
    get available() { return llmOrder.length > 0; },
    async translate(text, from, to) {
      const r = await complete({
        system: `You translate spoken deal terms into ${LANG_NAME[to] ?? to}. ${from === 'auto' ? 'The speaker may use any language, or mix two (for example Hindi and English, written in Latin letters). Work out what was said.' : `The speaker used ${LANG_NAME[from] ?? from}.`} Keep every number, name and amount exactly, and write numbers as digits, not words. Add nothing and leave nothing out. Output only the translation.`,
        user: text,
      });
      return { text: r.text, provider: r.provider };
    },
    async summarize({ transcript, terms, lang }) {
      const r = await complete({
        system: `Summarise a spoken agreement between two people in at most three short plain sentences in ${LANG_NAME[lang] ?? lang}. Use only what is stated. Keep every number and name exactly. Do not give legal advice and do not add terms.`,
        user: `Transcript:\n${transcript}\n\nTerms found by rules:\n${JSON.stringify(terms)}`,
      });
      return { text: r.text, provider: r.provider };
    },
    /** Extra loophole questions for an important deal. Returns [{en, hi?}] (validated, at most 4). */
    async extraQuestions({ transcript, terms, known }) {
      const r = await complete({
        json: true,
        system: 'You help two people close gaps in a spoken agreement. Suggest up to 4 short questions about things that could cause a dispute later and are NOT already answered. Plain words a worker would understand. Return JSON only: {"questions":[{"en":"...","hi":"... (Hindi, Devanagari)"}]}. Do not give legal advice.',
        user: `Transcript:\n${transcript}\n\nTerms:\n${JSON.stringify(terms)}\n\nAlready asked:\n${(known ?? []).join('\n')}`,
      });
      let parsed;
      try { parsed = JSON.parse(r.text.replace(/^```json\s*|```$/g, '')); } catch { return []; }
      return (Array.isArray(parsed?.questions) ? parsed.questions : [])
        .filter((q) => q && typeof q.en === 'string' && q.en.length > 5 && q.en.length < 200)
        .slice(0, 4)
        .map((q) => ({ en: q.en.trim(), hi: typeof q.hi === 'string' && q.hi.length < 250 ? q.hi.trim() : null, provider: r.provider }));
    },
  };

  // ---- text to speech -------------------------------------------------------------------------
  const tts = {
    get available() { return mode(config.ttsProvider) !== 'off' && keys.length > 0; },
    /** Returns { wav: Buffer (24 kHz mono 16-bit), provider }. */
    async speak({ text, lang = 'en' }) {
      const r = await gemini(config.geminiTtsModel, {
        // Only the text. Any instruction put in front of it is spoken aloud by the model (measured: the same sentence took
        // 13 to 20 seconds with an instruction and about 5 without). The language is read from the text itself, and
        // amounts are already written as words (speakWords) so numbers need no coaching.
        contents: [{ parts: [{ text: String(text) }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.geminiVoice } } } },
      });
      const part = r?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new Error('Gemini returned no audio.');
      const pcm = Buffer.from(part.inlineData.data, 'base64');
      const wav = pcm.subarray(0, 4).toString() === 'RIFF' ? pcm : pcmToWav(pcm, 24000);
      return { wav, provider: 'gemini' };
    },
  };

  return {
    stt, llm, tts,
    /** What the page may be told. Never includes a key. */
    info: () => ({ stt: stt.order, llm: llm.order, tts: tts.available ? ['gemini'] : [] }),
  };
}

export function pcmToWav(pcm, sampleRate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
