/** A model from a provider's own list, with only what that list states. */
export interface LlmModel {
  id: string;
  name?: string;
  /** The list prices it at 0. Absent means the list does not say, not that it costs money. */
  free?: true;
  /** The day the provider stops serving it, YYYY-MM-DD. */
  ends?: string;
}

/** What the `llm-key` function answers to `models`: the list, or why the provider gave none. */
export type LlmModelsResult = { ok: true; models: LlmModel[] } | { ok: false; status: number; detail?: string };

/** The same bounds as `llm_credential.model`. */
export const MODEL_ID_MAX = 100;

// For lists without a flag for tools: ids of models that make something other than text, or only judge or index it.
const NOT_CHAT = /embed|image|transcri|whisper|nano-banana|lyria|genie|orpheus|guard|\b(tts|audio|live|veo|omni|decision)\b/i;

const isZero = (price: unknown) => (typeof price === "string" && price.trim() !== "" ? Number(price) : price) === 0;

/**
 * Reads the answer of an OpenAI-style `/models`: the models that can chat with tools, as far as the
 * list tells, in its own order. Null when it is not a list at all.
 */
export function parseModelList(data: unknown, provider: string): LlmModel[] | null {
  // Some servers send the bare array.
  const rows = Array.isArray(data) ? data : (data as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return null;
  const models = new Map<string, LlmModel>();
  for (const r of rows as (Record<string, unknown> | null)[]) {
    if (typeof r?.id !== "string") continue;
    const id = provider === "gemini" ? r.id.replace(/^models\//, "") : r.id;
    if (!id.trim() || id.length > MODEL_ID_MAX || r.active === false) continue;
    // OpenRouter also lists models that only its batch API serves, or that answer with pictures or sound.
    if (Array.isArray(r.endpoints) && !r.endpoints.some((e) => String(e).endsWith("/chat/completions"))) continue;
    const makes = (r.architecture as { output_modalities?: unknown } | null | undefined)?.output_modalities;
    if (Array.isArray(makes) && makes.some((m) => m !== "text")) continue;
    if (Array.isArray(r.supported_parameters) ? !r.supported_parameters.includes("tools") : NOT_CHAT.test(id)) continue;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, MODEL_ID_MAX) : "";
    const price = r.pricing as Record<string, unknown> | null | undefined;
    models.set(id, {
      id,
      ...(name && name !== id && { name }),
      ...(isZero(price?.prompt) && isZero(price?.completion) && (price?.request === undefined || isZero(price.request)) && { free: true }),
      ...(typeof r.expiration_date === "string" && /^\d{4}-\d\d-\d\d/.test(r.expiration_date) && { ends: r.expiration_date.slice(0, 10) }),
    });
  }
  return [...models.values()];
}

/** Models with every typed word in their id or name, the one in use first. */
export function searchModels(models: readonly LlmModel[], query: string, current: string): LlmModel[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = models.filter((m) => {
    const text = `${m.id} ${m.name ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return [...hits.filter((m) => m.id === current), ...hits.filter((m) => m.id !== current)];
}

/** What was typed, when it could be a model id the list does not have: the list can fail or be incomplete. */
export function typedModel(models: readonly LlmModel[], query: string): string | null {
  const id = query.trim();
  return id && id.length <= MODEL_ID_MAX && !/\s/.test(id) && !models.some((m) => m.id === id) ? id : null;
}

/** The line under a model's id: its name, and what the provider says about price and end. */
export const modelNote = (m: LlmModel) => [m.name, m.free && "Free", m.ends && `Ends ${m.ends}`].filter(Boolean).join(" · ");
