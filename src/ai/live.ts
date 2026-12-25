// The first WebSocket message of a Gemini Live session for one side of a deal.

import { ACTIONS, agentDeclaration } from '../core/tools.ts';
import type { JsonSchema } from '../core/tools.ts';
import type { Deal, Side } from '../core/types.ts';
import { toGeminiSchema } from './schema.ts';
import { liveInstruction } from './prompts.ts';

export interface LiveSetupInput {
  deal: Deal;
  side: Side;
  model: string;
  voice: string;
  /** YYYY-MM-DD, so the agent can turn "in 30 days" into a date. */
  today?: string;
}

/** The speaker's screen language mapped to a BCP-47 code. en-IN is always added for code-switching. */
const LANGUAGE_HINTS: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN' };
const DEAL_WORDS = ['Gawah', 'rupee', 'rupees', 'lakh', 'lakhs', 'crore', 'crores', 'udhaar'];

const hasProperties = (schema: JsonSchema): boolean => Object.keys(schema.properties ?? {}).length > 0;

const uniq = (values: string[]): string[] => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

/**
 * The input-transcription hints. An empty config lets the model re-detect the language on every
 * short utterance and drift into unrelated scripts, so the languages the speaker is likely to use
 * are passed as hints (this biases, it does not lock out code-switching), with party names and the
 * deal's money words as custom vocabulary. The mode is VERBATIM: this is evidence, so filler words
 * and self-corrections are kept, never cleaned up.
 */
function transcriptionConfig(deal: Deal, side: Side): Record<string, unknown> {
  const person = side === 'a' ? deal.parties.a : deal.parties.b;
  const screen = person?.lang.split('-')[0]?.toLowerCase() ?? '';
  const languageCodes = uniq([LANGUAGE_HINTS[screen] ?? '', 'en-IN']);
  const names = uniq([deal.parties.a.name, deal.parties.b?.name].filter((name): name is string => Boolean(name)));
  return { languageCodes, customVocabulary: uniq([...names, ...DEAL_WORDS]), mode: 'VERBATIM' };
}

/**
 * Every tool is BLOCKING: Gemini 3.8 Live and Gemini 4 Live (at its default thinking level) run tools in the background unless told otherwise, and
 * this agent must not talk about an outcome before the result is in. save_draft and
 * record_approval are the gates where that matters most.
 */
export function liveDeclarations(side: Side): Record<string, unknown>[] {
  return ACTIONS.filter((def) => def.agent.includes(side)).map((def) => {
    const { name, description, parameters } = agentDeclaration(def);
    // Gemini refuses an object schema with no properties, so such a tool has no parameters.
    return { name, description, behavior: 'BLOCKING', ...(hasProperties(parameters) ? { parameters: toGeminiSchema(parameters) } : {}) };
  });
}

export function buildLiveSetup({ deal, side, model, voice, today }: LiveSetupInput): Record<string, unknown> {
  return {
    setup: {
      model: model.startsWith('models/') ? model : `models/${model}`,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
      systemInstruction: { parts: [{ text: liveInstruction(deal, side, today) }] },
      tools: [{ functionDeclarations: liveDeclarations(side) }],
      inputAudioTranscription: transcriptionConfig(deal, side),
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
      // The browser adds the handle here when it reconnects.
      sessionResumption: {},
      realtimeInputConfig: {
        // Tuned for a noisy shop: background sound should not easily count as speech, and a person
        // who pauses to think or to correct themselves should not be cut off. They can still interrupt.
        automaticActivityDetection: {
          startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
          endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
          prefixPaddingMs: 200,
          silenceDurationMs: 800,
        },
        activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
      },
    },
  };
}
