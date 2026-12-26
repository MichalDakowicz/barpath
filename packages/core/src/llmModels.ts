/** A model from a provider's own list, with only what that list states. */
export interface LlmModel {
  id: string;
  name?: string;
  /** The list prices it at 0. Absent means the list does not say, not that it costs money. */
  free?: true;
  /** The day the provider stops serving it, YYYY-MM-DD. */
  ends?: string;
  /** The model in use, which the list does not have. */
  missing?: true;
}

/** What the `llm-key` function answers to `models`: the list, or why the provider gave none. */
export type LlmModelsResult = { ok: true; models: LlmModel[]; cut?: true } | { ok: false; status: number; detail?: string };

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

/** At most this many models go to the apps; the longest list known has about 500. */
export const MODEL_LIST_MAX = 1000;

/** The list, cut when it is too long, but never without the model in use. */
export function capModels(models: LlmModel[], current: string): { models: LlmModel[]; cut?: true } {
  if (models.length <= MODEL_LIST_MAX) return { models };
  const kept = models.slice(0, MODEL_LIST_MAX);
  const used = models.find((m) => m.id === current);
  if (used && !kept.includes(used)) kept[MODEL_LIST_MAX - 1] = used;
  return { models: kept, cut: true };
}

/** The list with the model in use on top, also when the provider does not list it. */
export const withCurrent = (models: readonly LlmModel[], current: string): LlmModel[] => [
  models.find((m) => m.id === current) ?? { id: current, missing: true },
  ...models.filter((m) => m.id !== current),
];

/** Models with every typed word in their id or name. */
export function searchModels(models: readonly LlmModel[], query: string): LlmModel[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return models.filter((m) => {
    const text = `${m.id} ${m.name ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** What Enter in the search takes: the marked row, else a listed id typed in full. Search words are never taken as a model. */
export const enterPick = (options: readonly string[], active: number, hits: readonly LlmModel[], query: string): string | undefined => options[active] ?? hits.find((m) => m.id === query.trim())?.id;

/** The line over the list. `models` is null while it loads. */
export function modelListLine(models: readonly LlmModel[] | null, hits: readonly LlmModel[], cut: boolean): string {
  if (!models) return "Loading models…";
  const listed = hits.filter((m) => !m.missing).length;
  if (!models.some((m) => !m.missing)) return "The provider lists no models. Type a model id.";
  const count = !hits.length ? "No match." : `${listed} ${listed === 1 ? "model" : "models"}`;
  return cut ? `${count}${hits.length ? "." : ""} The provider has more than fit here: type the id of one that is missing.` : count;
}

/** What was typed, when it could be a model id the list does not have: the list can fail or be incomplete. */
export function typedModel(models: readonly LlmModel[], query: string): string | null {
  const id = query.trim();
  return id && id.length <= MODEL_ID_MAX && !/\s/.test(id) && !models.some((m) => m.id === id) ? id : null;
}

/** The line under a model's id: its name, and what the provider says about price and end. */
export const modelNote = (m: LlmModel) => [m.missing && "Not in the provider's list of chat models", m.name, m.free && "Free", m.ends && `Ends ${m.ends}`].filter(Boolean).join(" · ");
