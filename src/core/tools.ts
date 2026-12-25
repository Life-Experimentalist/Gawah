// The one description of every action. The dispatcher validates against it, the voice agent gets
// the `agent` ones as function declarations, and MCP lists the `mcp` ones.
//
// `parameters` is what a caller writes. The phone fills `deal_id` for the voice agent, and fills
// `reply` from the microphone, so a model can never write a person's answer for them.

export interface JsonSchema {
  type: 'object' | 'string' | 'integer' | 'number' | 'boolean' | 'array';
  description?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  enum?: string[];
}

export interface ActionDef {
  name: string;
  description: string;
  parameters: JsonSchema;
  /** Offered to the voice agent of this side. */
  agent: ('a' | 'b')[];
  /** Offered to MCP clients. */
  mcp: boolean;
  readOnly: boolean;
}

const str = (description: string): JsonSchema => ({ type: 'string', description });
const dueDate = str('YYYY-MM-DD, only when a date was said or clearly follows from what was said');
const when = str('The timing in the person\'s own words');

export const TERMS_SCHEMA: JsonSchema = {
  type: 'object',
  description: 'The deal exactly as said. Never add a term nobody said.',
  properties: {
    title: str('A short title'),
    kind: str('What sort of deal it is, for example "goods on credit", "loan", "work", "favour", "land sale", "plan", "promise", "statement"'),
    payments: {
      type: 'array',
      description: 'Money to be paid. Empty for a deal with no money.',
      items: {
        type: 'object',
        properties: {
          from: { type: 'string', enum: ['a', 'b'], description: 'Who pays. "a" started the deal' },
          to: { type: 'string', enum: ['a', 'b'] },
          rupees: { type: 'integer', description: 'Whole rupees' },
          what: str('What the payment is for'),
          dueDate,
          when,
        },
        required: ['from', 'to', 'rupees', 'what'],
      },
    },
    obligations: {
      type: 'array',
      description: 'Anything either person said they will do or give, apart from the payments',
      items: {
        type: 'object',
        properties: { who: { type: 'string', enum: ['a', 'b', 'both'] }, what: str('In the person\'s own words'), dueDate, when },
        required: ['who', 'what'],
      },
    },
    conditions: { type: 'array', items: { type: 'string' }, description: 'Conditions that were said' },
  },
  required: ['title', 'kind', 'payments', 'obligations', 'conditions'],
};

const dealId = str('The deal id');
const termsHash = str('The terms_hash returned by the check, sent back once the person has answered the read-back');
const replySchema: JsonSchema = {
  type: 'object',
  description: 'The person\'s answer. Filled by the phone.',
  properties: {
    via: { type: 'string', enum: ['voice', 'type', 'tap'] },
    clip: str('Hash of the uploaded audio'),
    transcript: str('Transcript of the audio'),
    text: str('Typed answer'),
    readback: str('What was read back'),
    lawyerAcknowledged: { type: 'boolean' },
  },
  required: ['via'],
};

const obj = (properties: Record<string, JsonSchema>, required: string[]): JsonSchema => ({ type: 'object', properties, required });

export const ACTIONS: ActionDef[] = [
  {
    name: 'get_deal',
    description: 'Read the current deal: status, terms, who has approved and any change asked for.',
    parameters: obj({ deal_id: dealId }, ['deal_id']),
    agent: ['a', 'b'], mcp: true, readOnly: true,
  },
  {
    name: 'save_draft',
    description: 'First call with terms only: the draft is checked against what was said. If it returns needs_work, ask the questions. If it returns read_back, read every term to the person and ask for a clear yes. After they answer, call again with the same terms and the terms_hash.',
    parameters: obj({ deal_id: dealId, terms: TERMS_SCHEMA, terms_hash: termsHash, reply: replySchema }, ['deal_id', 'terms']),
    agent: ['a'], mcp: true, readOnly: false,
  },
  {
    name: 'send_to_other',
    description: 'Send the approved draft to the other person, so they can hear it in their language.',
    parameters: obj({ deal_id: dealId }, ['deal_id']),
    agent: ['a'], mcp: true, readOnly: false,
  },
  {
    name: 'record_approval',
    description: 'Record the answer of the person who received the deal. Read every term to them first, then call this after they answer, with the terms_hash of the deal.',
    parameters: obj({ deal_id: dealId, terms_hash: termsHash, reply: replySchema }, ['deal_id', 'terms_hash']),
    agent: ['b'], mcp: false, readOnly: false,
  },
  {
    name: 'request_change',
    description: 'The person wants something changed or has a question for the other side. Hands the deal back and clears approvals.',
    parameters: obj({ deal_id: dealId, note: str('What they asked, in their own words') }, ['deal_id', 'note']),
    agent: ['a', 'b'], mcp: true, readOnly: false,
  },
  {
    name: 'withdraw',
    description: 'The initiator drops the deal before the other person approves. Only after they clearly say so.',
    parameters: obj({ deal_id: dealId }, ['deal_id']),
    agent: ['a'], mcp: true, readOnly: false,
  },
  {
    name: 'lawyer_brief',
    description: 'Write a short brief of this deal for a lawyer.',
    parameters: obj({ deal_id: dealId }, ['deal_id']),
    agent: ['a', 'b'], mcp: true, readOnly: false,
  },
  {
    name: 'start_amendment',
    description: 'After sealing, start a new deal that will replace the sealed one. The sealed record stays.',
    parameters: obj({ deal_id: dealId }, ['deal_id']),
    agent: ['a', 'b'], mcp: true, readOnly: false,
  },
  {
    name: 'add_statement',
    description: 'Store what the person said or typed. Called by the phone, not by a model.',
    parameters: obj({ deal_id: dealId, text: str('The words'), via: { type: 'string', enum: ['voice', 'type'] }, clip: str('Hash of the uploaded audio') }, ['deal_id', 'text', 'via']),
    agent: [], mcp: false, readOnly: false,
  },
  {
    name: 'log_step',
    description: 'Store a reply time or token use measured on the phone.',
    parameters: obj({
      deal_id: dealId, step: str('What happened'), reply_ms: { type: 'integer' }, model: str('Live model'),
      input_tokens: { type: 'integer' }, output_tokens: { type: 'integer' },
      input_audio_tokens: { type: 'integer' }, output_audio_tokens: { type: 'integer' },
    }, ['deal_id', 'step']),
    agent: [], mcp: false, readOnly: false,
  },
];

export const actionNamed = (name: string): ActionDef | undefined => ACTIONS.find((a) => a.name === name);

/** The schema the voice agent sees: the phone supplies deal_id and reply. */
export function agentDeclaration(def: ActionDef): { name: string; description: string; parameters: JsonSchema } {
  const { deal_id: _dealId, reply: _reply, ...properties } = def.parameters.properties ?? {};
  const required = (def.parameters.required ?? []).filter((k) => k in properties);
  return { name: def.name, description: def.description, parameters: { type: 'object', properties, required } };
}
