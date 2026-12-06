// The shared shapes. Imported by the server, the tests and the page, so keep this file free of
// Node and vendor imports.

/** A is the person who started the deal, B is the other person. */
export type Side = 'a' | 'b';
/** A language tag such as "hi", "te", "en". */
export type Lang = string;

export interface PersonRef {
  id: string;
  name: string;
  lang: Lang;
}

export interface Person extends PersonRef {
  /** SHA-256 of the secret key. The key itself is only ever held by the phone. */
  keyHash: string;
  /** SHA-256 of the sign-in code, a second way back in for a demo. Absent for older people. */
  codeHash?: string;
  createdAt: string;
}

export interface Payment {
  from: Side;
  to: Side;
  /** Whole rupees. */
  rupees: number;
  what: string;
  /** ISO date (YYYY-MM-DD) when one was said or clearly follows from what was said. */
  dueDate?: string;
  /** The timing as the person said it, for example "45 din mein". */
  when?: string;
}

export interface Obligation {
  who: Side | 'both';
  what: string;
  dueDate?: string;
  when?: string;
}

export interface Terms {
  title: string;
  /** Free text chosen by the agent, for example "goods on credit", "favour", "land sale". */
  kind: string;
  payments: Payment[];
  obligations: Obligation[];
  conditions: string[];
}

export type Strictness = 'casual' | 'standard' | 'important';
export type LawyerLevel = 'none' | 'suggest' | 'strong';

export interface LawyerAdvice {
  level: LawyerLevel;
  reasons: string[];
}

export interface Issue {
  kind: 'missing' | 'unclear' | 'not_said' | 'noise';
  field: string;
  why: string;
  /** The question to ask the person, in that person's language. */
  ask: string;
}

/** What the Judge says about a draft. */
export interface DraftVerdict {
  allowed: boolean;
  /** Why it is not allowed, in the speaker's language. Empty when allowed. */
  refusal: string;
  /** Empty when the draft matches what was said and nothing needs asking. */
  issues: Issue[];
  strictness: Strictness;
  lawyer: LawyerAdvice;
  /** An earlier deal between the same two people that this one appears to repeat, or "". */
  sameAsDealId: string;
}

export type ReplyDecision = 'yes' | 'no' | 'change' | 'unclear';

/** What the Judge says about a reply to a read-back. */
export interface ReplyVerdict {
  decision: ReplyDecision;
  /** What the Judge heard, in the original words. */
  heard: string;
  /** Whether the read-back covered every term. Always true when there was no spoken read-back. */
  readbackComplete: boolean;
  /** Whether the person acknowledged the lawyer suggestion. */
  acknowledgesLawyer: boolean;
  /** What to ask next when the decision is not "yes". */
  ask: string;
}

export interface Summary {
  lang: Lang;
  title: string;
  lines: string[];
  /** Plain sentences the voice agent can say to this person. */
  spoken: string;
}

export interface ModelUse {
  task: 'judge-draft' | 'judge-reply' | 'summary' | 'brief' | 'live';
  model: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  inputAudioTokens: number;
  outputAudioTokens: number;
  /** True for the scripted stand-in used without keys. Never count it as a model run. */
  fake: boolean;
}

export interface Clip {
  sha256: string;
  bytes: number;
  mime: string;
  by: Side;
  at: string;
}

export interface Statement {
  id: string;
  by: Side;
  at: string;
  via: 'voice' | 'type';
  text: string;
  clip?: string;
}

/** How a person answered a read-back. */
export type Reply =
  | { via: 'tap'; lawyerAcknowledged?: boolean }
  | { via: 'type'; text: string; readback?: string }
  | { via: 'voice'; clip: string; transcript?: string; readback?: string };

export interface Approval {
  side: Side;
  at: string;
  via: Reply['via'];
  termsHash: string;
  /** What the person said or typed. Empty for a tap. */
  heard: string;
  clip?: string;
  lawyerAcknowledged: boolean;
}

export interface Assessment {
  termsHash: string;
  strictness: Strictness;
  lawyer: LawyerAdvice;
  sameAsDealId: string;
  model: string;
  at: string;
}

export interface Brief {
  markdown: string;
  at: string;
  model: string;
}

export type DealStatus = 'drafting' | 'sent' | 'sealed' | 'withdrawn';

export interface Deal {
  id: string;
  createdAt: string;
  updatedAt: string;
  inviteCode: string;
  parties: { a: PersonRef; b?: PersonRef };
  status: DealStatus;
  consent: Partial<Record<Side, string>>;
  statements: Statement[];
  clips: Clip[];
  /** Counts saved versions. 0 until the first approval. */
  version: number;
  terms?: Terms;
  termsHash?: string;
  assessment?: Assessment;
  /** A draft that passed the Judge and is waiting for the read-back answer. */
  proposed?: { terms: Terms; assessment: Assessment };
  approvals: Partial<Record<Side, Approval>>;
  summaries?: Record<Lang, Summary>;
  changeRequest?: { by: Side; note: string; at: string };
  /** When the current version went to the other person. */
  sentAt?: string;
  brief?: Brief;
  /** The sealed deal this one replaces. */
  amends?: { dealId: string; hash: string };
  sealed?: { at: string; seq: number; hash: string };
}

export interface ActivityEntry {
  id: string;
  dealId: string;
  at: string;
  actor: 'agent' | 'person' | 'gawah';
  side?: Side;
  via: 'agent' | 'tap' | 'type' | 'mcp' | 'server';
  action: string;
  ok: boolean;
  code?: string;
  summary: string;
  /** Server time spent on the action. */
  ms: number;
  /** Voice reply time measured on the phone: end of speech to first audio back. */
  replyMs?: number;
  /** True when this step needed a person. */
  human: boolean;
  models: ModelUse[];
}

export interface RecordBody {
  schema: 'gawah.record/2';
  note: string;
  dealId: string;
  amends?: { dealId: string; hash: string };
  parties: { a: PersonRef; b: PersonRef };
  terms: Terms;
  termsHash: string;
  strictness: Strictness;
  lawyer: LawyerAdvice;
  consent: Partial<Record<Side, string>>;
  statements: Statement[];
  clips: Clip[];
  approvals: { a: Approval; b: Approval };
  summaries: Record<Lang, Summary>;
  judgeModel: string;
  sealedAt: string;
}

export interface SealedRecord {
  seq: number;
  prevHash: string;
  hash: string;
  body: RecordBody;
}

export type ErrorCode =
  | 'needs_work'
  | 'refused'
  | 'not_a_yes'
  | 'stale_terms'
  | 'lawyer_not_acknowledged'
  | 'no_consent'
  | 'wrong_state'
  | 'invalid'
  | 'forbidden'
  | 'not_found'
  | 'ai_unavailable'
  | 'conflict';

export type ActionResult =
  | ({ ok: true } & Record<string, unknown>)
  | ({ ok: false; code: ErrorCode; message: string } & Record<string, unknown>);

/** A deal as one of its two people sees it. */
export interface DealView extends Omit<Deal, 'inviteCode'> {
  me: Side;
  /** Only the initiator sees it, and only while nobody has joined. */
  inviteCode?: string;
}

export interface LiveSession {
  provider: 'gemini' | 'fake' | 'vertex-relay';
  /** One-use token. Empty for the fake and same-origin relay. */
  token: string;
  /** WebSocket URL without the token for Gemini, or a same-origin relay URL. */
  url: string;
  model: string;
  expiresAt: string;
  /** The setup message the phone sends first. */
  setup: Record<string, unknown>;
  /** What the phone says to the agent as a new call opens, when the agent has something to say first. */
  opening?: string;
}
