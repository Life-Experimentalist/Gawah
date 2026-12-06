// Everything the core needs from the outside world. Each host (a laptop, Cloud Run, a later
// move elsewhere) supplies its own implementations. Nothing here may name a vendor.

import type {
  ActivityEntry, Deal, DraftVerdict, Lang, LiveSession, ModelUse, Person, PersonRef,
  ReplyVerdict, SealedRecord, Side, Statement, Summary, Terms, LawyerAdvice,
} from './types.ts';

export interface Versioned<T> {
  value: T;
  /** Opaque revision used for optimistic concurrency. */
  rev: string;
}

export interface PeopleRepo {
  create(person: Person): Promise<void>;
  get(id: string): Promise<Person | null>;
  findByCode(codeHash: string): Promise<Person | null>;
}

export interface DealRepo {
  create(deal: Deal): Promise<void>;
  get(id: string): Promise<Versioned<Deal> | null>;
  /** Writes only if the stored revision is still `rev`. Returns false when someone else won. */
  replace(deal: Deal, rev: string): Promise<boolean>;
  listFor(personId: string): Promise<Deal[]>;
  findByInvite(code: string): Promise<Deal | null>;
}

export interface ActivityRepo {
  add(entry: ActivityEntry): Promise<void>;
  /** Oldest first. */
  list(dealId: string): Promise<ActivityEntry[]>;
}

/** Append only. There is deliberately no update and no delete. */
export interface LedgerRepo {
  head(): Promise<{ seq: number; hash: string } | null>;
  /** Atomically creates the entry only if both the sequence number and the deal are unused. */
  append(record: SealedRecord): Promise<'appended' | 'seq_taken' | 'already_sealed'>;
  byDeal(dealId: string): Promise<SealedRecord | null>;
  /** Ordered by sequence number. */
  all(): Promise<SealedRecord[]>;
}

export interface BlobStore {
  /** Keys are content hashes, so writing an existing key again is a no-op. */
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
}

export interface AudioInput {
  mime: string;
  bytes: Uint8Array;
}

export interface AiResult<T> {
  value: T;
  use: ModelUse;
}

export interface EarlierDeal {
  dealId: string;
  at: string;
  /** Names, so that "a" and "b" in these terms can be read. */
  parties: { a: string; b: string };
  terms: Terms;
}

export interface AssessInput {
  terms: Terms;
  parties: { a: PersonRef; b?: PersonRef };
  statements: Statement[];
  audio: AudioInput[];
  earlier: EarlierDeal[];
  today: string;
}

export interface CheckReplyInput {
  terms: Terms;
  parties: { a: PersonRef; b?: PersonRef };
  side: Side;
  lawyer: LawyerAdvice;
  /** What the voice agent said when reading the deal back, from its output transcript. */
  readback: string;
  /** Typed reply, or the phone's transcript of a spoken one. The audio wins if they differ. */
  text: string;
  audio?: AudioInput;
}

export interface SummariseInput {
  terms: Terms;
  parties: { a: PersonRef; b?: PersonRef };
  langs: Lang[];
}

export interface BriefInput {
  terms: Terms;
  parties: { a: PersonRef; b?: PersonRef };
  statements: Statement[];
  lawyer: LawyerAdvice;
  lang: Lang;
}

/** The Judge and the Writer. Implementations throw AiUnavailable rather than guess. */
export interface Ai {
  assess(input: AssessInput): Promise<AiResult<DraftVerdict>>;
  checkReply(input: CheckReplyInput): Promise<AiResult<ReplyVerdict>>;
  summarise(input: SummariseInput): Promise<AiResult<Summary[]>>;
  brief(input: BriefInput): Promise<AiResult<string>>;
}

export class AiUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailable';
  }
}

export interface LiveRequest {
  deal: Deal;
  side: Side;
}

export interface LiveTokens {
  mint(request: LiveRequest): Promise<LiveSession>;
}

export interface Notifier {
  notify(personId: string, note: { dealId: string; kind: 'proposal' | 'change' | 'sealed' | 'withdrawn' }): Promise<void>;
}

export interface Deps {
  people: PeopleRepo;
  deals: DealRepo;
  activity: ActivityRepo;
  ledger: LedgerRepo;
  blobs: BlobStore;
  ai: Ai;
  live: LiveTokens;
  notifier: Notifier;
  now(): Date;
  /** A new unguessable id with the given prefix. */
  newId(prefix: string): string;
}
