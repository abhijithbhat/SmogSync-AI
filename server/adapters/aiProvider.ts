import { GoogleGenAI, Type, type Schema } from '@google/genai';
import {
  ExtractedConstraintPatchSchema,
  ExplainPlanResponseSchema,
  SYNCMIND_LIMITS,
  type ExplainPlanRequest,
  type ExplainPlanResponse,
  type ExtractedConstraintPatch,
} from '../../shared/schemas/domain.js';
import { INDOOR_RECOMMENDATION_CATALOGUE } from '../../src/data/evidence/indoorCatalogue.js';
import { explainPlanDeterministically, extractConstraintsDeterministically } from '../../shared/syncMindFallback.js';
export { explainPlanDeterministically, extractConstraintsDeterministically } from '../../shared/syncMindFallback.js';
import { logStructured } from '../middleware/security.js';

export interface ExtractionResult {
  mode: 'gemini' | 'deterministic_fallback';
  modelUsed: string | null;
  extracted: ExtractedConstraintPatch;
  fallbackReason: string | null;
}

export interface SyncMindProvider {
  extractConstraints(text: string, currentCity?: string): Promise<ExtractionResult>;
  explainPlan(request: ExplainPlanRequest): Promise<ExplainPlanResponse>;
}

const VALID_INDOOR_IDS = new Set(INDOOR_RECOMMENDATION_CATALOGUE.map((item) => item.id));

export interface GeminiClientLike {
  generateJson(params: {
    model: string;
    systemInstruction: string;
    contents: string;
    responseSchema: Schema;
    signal: AbortSignal;
  }): Promise<string | undefined>;
}

export function createSdkGeminiClient(apiKey: string): GeminiClientLike {
  const client = new GoogleGenAI({ apiKey });
  return {
    async generateJson({ model, systemInstruction, contents, responseSchema, signal }) {
      const response = await client.models.generateContent({
        model, contents, config: {
          systemInstruction, responseMimeType: 'application/json', responseSchema,
          abortSignal: signal, maxOutputTokens: 800,
        },
      });
      return response.text;
    },
  };
}

// Only these neutral task words and time tokens may leave the adapter. Unsupported
// text remains in the deterministic fallback, including unknown names and addresses.
const CONSTRAINT_TOKEN = /^(?:office|work|fixed|protect|budget|cannot|afford|no|yes|have|hepa|purifier|incense|dhoop|want|share|community|out|join|exposure|extra|time|minutes|min|grocery|market|pharmacy|walk|exercise|errand|between|and|from|to|am|pm|low|zero|free|max|at|most|up)$/i;
const FACTS = ['routine', 'fairness', 'journeys', 'indoor'] as const;

export class HybridSyncMindProvider implements SyncMindProvider {
  private readonly geminiClient: GeminiClientLike | null;
  private readonly model: string;
  private readonly timeoutMs: number;
  private inFlight = 0;

  constructor(options: { geminiClient?: GeminiClientLike | null; model: string; timeoutMs?: number }) {
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.geminiClient = options.geminiClient ?? null;
  }

  private async generate(systemInstruction: string, contents: string, responseSchema: Schema): Promise<unknown> {
    if (!this.geminiClient || this.inFlight >= 2) throw Error('PROVIDER_UNAVAILABLE');
    this.inFlight++;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const operation = Promise.resolve().then(() => this.geminiClient!.generateJson({
      model: this.model, systemInstruction, contents, responseSchema, signal: controller.signal,
    })).finally(() => { this.inFlight--; });
    try {
      const raw = await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(Error('PROVIDER_TIMEOUT')); }, this.timeoutMs);
        }),
      ]);
      if (!raw || raw.length > 16_384) throw Error('INVALID_PROVIDER_RESPONSE');
      return JSON.parse(raw);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async extractConstraints(text: string): Promise<ExtractionResult> {
    const fallback = () => ({
      mode: 'deterministic_fallback' as const, modelUsed: null,
      extracted: extractConstraintsDeterministically(text),
      fallbackReason: this.geminiClient ? 'External extraction unavailable. A deterministic result was used.' :
        'External processing is disabled. The SmogSync server applied local rules.',
    });
    if (!this.geminiClient) return fallback();
    const tokens = (text.toLowerCase().match(/[a-z]+|\d+/g) ?? []).filter((token) => CONSTRAINT_TOKEN.test(token)).slice(0, 100);
    if (tokens.length === 0) return fallback();
    try {
      const candidate = await this.generate(
        'Extract household schedule constraints from neutral tokens. Leave uncertain fields null. Follow the response schema.',
        JSON.stringify({ tokens, recognisedWindows: extractConstraintsDeterministically(text).activityUpdates.map(({ matchTitleOrCategory, windowStartMinute, windowEndMinute }) => [matchTitleOrCategory, windowStartMinute, windowEndMinute]) }), {
          type: Type.OBJECT,
          properties: {
            budgetCategory: { type: Type.STRING, nullable: true, enum: ['zero_budget', 'low_budget', 'moderate_budget', 'flexible_budget'] },
            hasHepaPurifier: { type: Type.BOOLEAN, nullable: true },
            usesIncenseOrDhoop: { type: Type.BOOLEAN, nullable: true },
            voluntaryParticipation: { type: Type.BOOLEAN, nullable: true },
            maxAdditionalTimeMinutes: { type: Type.INTEGER, nullable: true },
            maxAdditionalExposureUgH: { type: Type.NUMBER, nullable: true },
            activityUpdates: { type: Type.ARRAY, maxItems: String(SYNCMIND_LIMITS.activityUpdates), items: {
              type: Type.OBJECT, properties: {
                matchTitleOrCategory: { type: Type.STRING },
                isFixed: { type: Type.BOOLEAN, nullable: true },
                windowStartMinute: { type: Type.INTEGER, nullable: true },
                windowEndMinute: { type: Type.INTEGER, nullable: true },
              }, required: ['matchTitleOrCategory'],
            } },
          },
        });
      if (!candidate || typeof candidate !== 'object') throw Error('INVALID_PROVIDER_RESPONSE');
      const record = candidate as Record<string, unknown>;
      const updates = Array.isArray(record.activityUpdates) ? record.activityUpdates.map((update) => ({
        isFixed: null, windowStartMinute: null, windowEndMinute: null, ...update, transportMode: null,
      })) : [];
      const parsed = ExtractedConstraintPatchSchema.parse({
        budgetCategory: null, hasHepaPurifier: null, usesIncenseOrDhoop: null,
        voluntaryParticipation: null, maxAdditionalTimeMinutes: null, maxAdditionalExposureUgH: null,
        ...record, activityUpdates: updates, summary: 'Review the extracted old and new values before applying.', warnings: [],
      });
      return { mode: 'gemini', modelUsed: this.model, extracted: parsed, fallbackReason: null };
    } catch {
      logStructured('warn', 'syncmind_extract_fallback', { code: 'PROVIDER_RESULT_UNAVAILABLE' });
      return fallback();
    }
  }

  async explainPlan(request: ExplainPlanRequest): Promise<ExplainPlanResponse> {
    const fallback = () => explainPlanDeterministically(request, this.geminiClient
      ? 'External explanation unavailable. A deterministic result was used.'
      : 'External processing is disabled. The SmogSync server rendered the plan summary.');
    if (!this.geminiClient) return fallback();
    const { planContext } = request;
    const approved = new Set(planContext.approvedIndoorIds.filter((id) => VALID_INDOOR_IDS.has(id)));
    try {
      const question = request.question.toLowerCase();
      const intent = /fair|reject|consent/.test(question) ? 'fairness' :
        /indoor|budget|clean/.test(question) ? 'indoor' : /distance|trip|emission/.test(question) ? 'journeys' : 'routine';
      const candidate = await this.generate(
        'Select relevant fact IDs and eligible indoor recommendation IDs for this topic. Return IDs only.',
        JSON.stringify({ intent, facts: FACTS, sourceState: planContext.dataState, approvedIndoorIds: [...approved] }),
        { type: Type.OBJECT, properties: {
          facts: { type: Type.ARRAY, items: { type: Type.STRING, enum: [...FACTS] } },
          referencedIndoorIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        }, required: ['facts', 'referencedIndoorIds'] });
      if (!candidate || typeof candidate !== 'object') throw Error('INVALID_PROVIDER_RESPONSE');
      const record = candidate as Record<string, unknown>;
      if (!Array.isArray(record.referencedIndoorIds) && !Array.isArray(record.facts)) throw Error('INVALID_PROVIDER_RESPONSE');
      const ids = Array.isArray(record.referencedIndoorIds)
        ? [...new Set(record.referencedIndoorIds.filter((id): id is string => typeof id === 'string' && approved.has(id)))].slice(0, 6)
        : [];
      const facts = new Set<string>(Array.isArray(record.facts) ? record.facts.filter((item): item is typeof FACTS[number] => FACTS.includes(item)) : []);
      const rendered = explainPlanDeterministically(request, null, facts);
      return ExplainPlanResponseSchema.parse({ ...rendered, mode: 'gemini', modelUsed: this.model, referencedIndoorIds: ids });
    } catch {
      logStructured('warn', 'syncmind_explain_fallback', { code: 'PROVIDER_RESULT_UNAVAILABLE' });
      return fallback();
    }
  }
}
