import { APP_VERSION, DATA_LIMITS, LLM_MODES, type LlmMode } from "@1930-tez/shared";

/** Mode the server will actually use for this process (never "auto"). */
export type EffectiveLlmMode = Exclude<LlmMode, "auto">;

export interface AppConfig {
  readonly port: number;
  readonly host: string;
  /** Directory containing state.json. Never served statically. */
  readonly dataDir: string;
  /** Server-side only. Never serialized, logged, or returned. */
  readonly geminiApiKey: string | null;
  readonly geminiModel: string;
  readonly llmMode: LlmMode;
  readonly effectiveLlmMode: EffectiveLlmMode;
  readonly keysMissing: string[];
  readonly version: string;
  readonly maxBodyBytes: number;
  readonly rateLimitMax: number;
  readonly rateLimitWindow: string;
}

const DEFAULT_PORT = 8080;
const DEFAULT_MODEL = "gemini-3.8-flash";
const DEFAULT_HOST = "0.0.0.0";

function parsePort(value: string | undefined): number {
  if (!value) return DEFAULT_PORT;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) return DEFAULT_PORT;
  return parsed;
}

function parseLlmMode(value: string | undefined): LlmMode {
  const candidate = (value ?? "").trim().toLowerCase();
  return (LLM_MODES as readonly string[]).includes(candidate) ? (candidate as LlmMode) : "auto";
}

function parseModel(value: string | undefined): string {
  const candidate = (value ?? "").trim();
  return candidate.length > 0 ? candidate : DEFAULT_MODEL;
}

function parseDataDir(value: string | undefined, nodeEnv: string | undefined): string {
  const candidate = (value ?? "").trim();
  if (candidate.length > 0) return candidate;
  return nodeEnv === "production" ? "/data" : "./data";
}

function resolveEffectiveMode(mode: LlmMode, hasKey: boolean): EffectiveLlmMode {
  switch (mode) {
    case "mock":
      return "mock";
    case "fallback":
      return "fallback";
    case "gemini":
      // "gemini" requests Gemini, but key-less deployments must still run.
      return hasKey ? "gemini" : "fallback";
    case "auto":
      return hasKey ? "gemini" : "fallback";
  }
}

/**
 * Parse configuration from the environment without ever throwing.
 * A missing or empty GEMINI_API_KEY is a supported, fully functional mode.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawKey = (env.GEMINI_API_KEY ?? "").trim();
  const geminiApiKey = rawKey.length > 0 ? rawKey : null;
  const hasKey = geminiApiKey !== null;
  const llmMode = parseLlmMode(env.LLM_MODE);

  return {
    port: parsePort(env.PORT),
    host: (env.HOST ?? "").trim() || DEFAULT_HOST,
    dataDir: parseDataDir(env.DATA_DIR, env.NODE_ENV),
    geminiApiKey,
    geminiModel: parseModel(env.GEMINI_MODEL),
    llmMode,
    effectiveLlmMode: resolveEffectiveMode(llmMode, hasKey),
    keysMissing: hasKey ? [] : ["GEMINI_API_KEY"],
    version: APP_VERSION,
    maxBodyBytes: DATA_LIMITS.maxBodyBytes,
    rateLimitMax: DATA_LIMITS.maxRatePerMinute,
    rateLimitWindow: "1 minute",
  };
}

/** Safe subset for logs. Deliberately excludes the API key. */
export interface SafeConfigSummary {
  readonly port: number;
  readonly data_dir: string;
  readonly llm_mode: LlmMode;
  readonly effective_llm_mode: EffectiveLlmMode;
  readonly gemini_model: string;
  readonly gemini_key_configured: boolean;
}

export function safeConfigSummary(config: AppConfig): SafeConfigSummary {
  return {
    port: config.port,
    data_dir: config.dataDir,
    llm_mode: config.llmMode,
    effective_llm_mode: config.effectiveLlmMode,
    gemini_model: config.geminiModel,
    gemini_key_configured: config.geminiApiKey !== null,
  };
}
