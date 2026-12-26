import { CLAUDE_BASE_URL, CLAUDE_COACH_MODEL, CLAUDE_PROVIDER } from "./claude";

/** AI providers a user can connect with their own key: Claude, and OpenAI-compatible ones. Local ones (Ollama, LM Studio) stay on the device and are not listed here. */
export interface LlmProvider {
  /** Stored as `provider` in `llm_credential`: lowercase letters, digits, - and _. */
  id: string;
  label: string;
  /** Null for a provider the user types in. */
  baseUrl: string | null;
  /** A starting point; any model the provider offers works. */
  model: string;
  keyUrl: string | null;
  /** Where credit and spend limits are, as the lifter types it. */
  billing?: string;
  steps: string[];
  /** Shown next to the provider when its terms touch the user's data. */
  warning?: string;
}

export const GEMINI_FREE_TIER_WARNING =
  "Google's free Gemini tier may use what you send to improve its models. The coach sees your training history, and later your sleep and HRV. Use a key with billing turned on if you would rather it didn't. If you're in the European Economic Area, Switzerland or the United Kingdom, Google applies its terms for paid services to the free tier too, and doesn't use what you send to improve its products.";

export const LLM_PROVIDERS: LlmProvider[] = [
  {
    id: "gemini",
    label: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-helium",
    keyUrl: "https://aistudio.google.com/apikey",
    billing: "aistudio.google.com/billing",
    steps: ["Open Google AI Studio and sign in with a Google account.", "Choose Create API key (a new project is fine) and copy it.", "Paste it below and save, then press Test."],
    warning: GEMINI_FREE_TIER_WARNING,
  },
  {
    id: CLAUDE_PROVIDER,
    label: "Claude",
    // Fixed: the server ignores any other address or model for Claude.
    baseUrl: CLAUDE_BASE_URL,
    model: CLAUDE_COACH_MODEL,
    keyUrl: "https://platform.claude.com/keys/api-keys",
    billing: "platform.claude.com/spending/billing",
    steps: [
      "Sign in to the Claude Console and choose Create key. For its scope pick a workspace, not Organization, then copy the key.",
      "The coach uses API credit, bought in the Console. A Claude Pro subscription does not pay for it; Max includes a monthly API credit once you link it to the Console.",
      "Under Spend limits in the Console, set a monthly limit. It is the only hard stop.",
      "Paste the key below and save, then press Test.",
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemini-helium",
    keyUrl: "https://openrouter.ai/keys",
    billing: "openrouter.ai/settings/credits",
    steps: ["Open OpenRouter and sign in.", "Create a key under Keys and copy it.", "Paste it below and save, then press Test."],
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
    keyUrl: "https://console.groq.com/keys",
    billing: "console.groq.com/settings/billing",
    steps: ["Open the Groq console and sign in.", "Create an API key and copy it.", "Paste it below and save, then press Test."],
  },
  {
    id: "custom",
    label: "Other",
    baseUrl: null,
    model: "",
    keyUrl: null,
    steps: ["Use any provider that speaks the OpenAI chat API over https.", "The base URL is the part before /chat/completions, e.g. https://api.example.com/v1.", "Paste the key below and save, then press Test."],
  },
];

export const DEFAULT_LLM_PROVIDER = "gemini";

/** Shown instead of a model: Claude's models are fixed. */
export const CLAUDE_MODELS_LINE = "Haiku answers in chat, Sonnet works on your plans";

export const llmProvider = (id: string) => LLM_PROVIDERS.find((p) => p.id === id);
export const llmProviderLabel = (id: string) => llmProvider(id)?.label ?? id;

/** What `my_llm_keys()` returns: everything about a saved key except the key. */
export interface LlmKeyInfo {
  provider: string;
  base_url: string;
  model: string;
  key_last4: string;
  updated_at: string;
}

export interface LlmKeyForm {
  provider: string;
  baseUrl: string;
  model: string;
  key: string;
}

/** The first thing wrong with the form, in words for the user, or null. The server checks again. */
export function checkLlmForm(f: LlmKeyForm): string | null {
  if (!/^\S{8,512}$/.test(f.key.trim())) return "Paste the whole key, without spaces.";
  const model = f.model.trim();
  if (model.length < 1 || model.length > 100) return "Enter a model name.";
  if (llmProvider(f.provider)?.baseUrl === null) {
    try {
      if (new URL(f.baseUrl.trim()).protocol !== "https:") throw new Error();
    } catch {
      return "The base URL must be a full address starting with https://.";
    }
  }
  return null;
}

const SAVE_ERRORS: Record<string, string> = {
  bad_key: "That key doesn't look right. Paste the whole key, without spaces.",
  bad_model: "Enter a model name.",
  bad_base_url: "That base URL isn't allowed. It has to be a public https address.",
  bad_provider: "Unknown provider.",
  fixed_model: "Claude's models are fixed.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  not_signed_in: "Sign in again, then retry.",
  not_configured: "Keys can't be saved yet: the server isn't set up for it.",
  no_key: "No key saved for that provider yet.",
  cannot_decrypt: "The saved key can't be read any more. Save it again.",
};

export const llmErrorMessage = (code: string | undefined) => (code && SAVE_ERRORS[code]) || "Something went wrong. Check your connection and try again.";

export interface LlmTestResult {
  ok: boolean;
  status: number;
  reply?: string;
  detail?: string;
}

/** True when the provider says it does not serve this model (any more). Each has its own words for it, with a 400, 404 or 410. */
export const modelNotServed = (status: number, detail: string | undefined) =>
  [400, 404, 410].includes(status) &&
  /\bmodel[\s\S]*(not found|does(n't| not) exist|no longer|(been|is) (decommissioned|deprecated|retired))|not a valid model|invalid model|no endpoints found (for|that support)/i.test(detail ?? "");

/** True when the provider refuses the key itself. Gemini says so with a 400. */
export const keyRefused = (status: number, detail: string | undefined) =>
  status === 401 || status === 403 || (status === 400 && /api[ _-]?key[\s\S]*(not valid|invalid|incorrect|expired|not found)|(invalid|incorrect|expired)[\s\S]{0,20}api[ _-]?key/i.test(detail ?? ""));

/** A provider as the subject of a message; its name when it has one. */
export const llmProviderSays = (id: string | undefined) => (id && id !== "custom" ? llmProviderLabel(id) : "The AI provider");

/** True when the provider refuses over money: no credit left, or a spend limit reached there. Claude says so with a 400 or 429 too, OpenRouter's key limit with a 403. */
export const outOfMoney = (status: number, detail: string | undefined) =>
  status === 402 ||
  ([400, 403, 429].includes(status) && /reached your [\w ]*API usage limits|credit balance|key limit exceeded|insufficient (credit|balance|funds)|spend(ing)? (limit|cap)/i.test(detail ?? ""));

export function outOfMoneyMessage(provider: string | undefined): string {
  const page = provider && llmProvider(provider)?.billing;
  return `${llmProviderSays(provider)} says your credit there has run out or your spend limit is reached. Check it ${page ? `at ${page}` : "on the provider's billing page"}.`;
}

export function llmTestMessage(r: LlmTestResult, provider?: string): string {
  if (r.ok) return "Works. The model answered.";
  if (outOfMoney(r.status, r.detail)) return outOfMoneyMessage(provider);
  if (modelNotServed(r.status, r.detail)) return `The provider doesn't offer this model. Choose another with Change model. It says: ${r.detail}`;
  if (keyRefused(r.status, r.detail)) return "The provider refused this key. Check that you copied all of it.";
  if (r.status === 404) return r.detail ? `The provider says: ${r.detail}` : "The provider doesn't know that model or address.";
  if (r.status === 429) return "The provider says you're out of quota or going too fast. Try again later.";
  if (r.status === 0) return "Couldn't reach the provider.";
  return r.detail ? `The provider answered ${r.status}: ${r.detail}` : `The provider answered ${r.status}.`;
}
