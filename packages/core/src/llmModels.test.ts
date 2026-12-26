import { describe, expect, it } from "vitest";
import { modelNote, parseModelList, searchModels, typedModel, type LlmModel } from "./llmModels";

const ids = (data: unknown, provider: string) => parseModelList(data, provider)?.map((m) => m.id);

/** A row as OpenRouter sends it, with what differs. */
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Maker: ${id}`,
  architecture: { output_modalities: ["text"] },
  pricing: { prompt: "0.0000015", completion: "0.0000075" },
  supported_parameters: ["max_tokens", "tools"],
  expiration_date: null,
  endpoints: ["/api/v1/chat/completions", "/api/v1/messages"],
  ...over,
});

describe("parseModelList", () => {
  // Bug: the prefix stays, so the model in use is not marked and a second spelling gets saved.
  it("Gemini: drops the models/ prefix and what cannot chat", () => {
    const data = ["models/gemini-helium", "models/gemini-4-hydrogen", "models/gemini-embedding-2", "models/gemini-3.1-flash-image", "models/gemini-3.8-flash-tts", "models/gemini-4-live", "models/gemini-omni-flash", "models/veo-4"].map((id) => ({ id, object: "model" }));
    expect(parseModelList({ object: "list", data }, "gemini")).toEqual([{ id: "gemini-helium" }, { id: "gemini-4-hydrogen" }]);
  });

  // Bug: a listed model that the coach cannot use at all: no tools, batch API only, or answers in pictures.
  it("OpenRouter: keeps only models that chat with tools", () => {
    const data = [
      row("google/gemini-helium"),
      row("no/tools", { supported_parameters: ["max_tokens"] }),
      row("google/gemini-helium:batch", { endpoints: ["/api/v1/batches"] }),
      row("google/gemini-nano-banana-3", { architecture: { output_modalities: ["image", "text"] } }),
      // The list says it can, so its name does not count against it.
      row("qwen/qwen3.8-omni-flash"),
    ];
    expect(ids({ data }, "openrouter")).toEqual(["google/gemini-helium", "qwen/qwen3.8-omni-flash"]);
  });

  // Bug: "Free" on a model that costs money, because a price is missing, empty or per request.
  it("says free only when the list prices it at 0", () => {
    const free = (pricing: unknown) => parseModelList({ data: [row("a/b:free", { pricing })] }, "openrouter")![0]!.free;
    expect(free({ prompt: "0", completion: "0" })).toBe(true);
    for (const p of [undefined, null, {}, { prompt: "0" }, { prompt: "", completion: "" }, { prompt: null, completion: null }, { prompt: "0", completion: "0.1" }, { prompt: "0", completion: "0", request: "0.01" }]) expect(free(p), JSON.stringify(p)).toBeUndefined();
  });

  it("Groq: leaves out models that are off or only transcribe, speak or guard", () => {
    const data = [{ id: "openai/gpt-oss-120b", active: true }, { id: "old", active: false }, { id: "whisper-large-v3", active: true }, { id: "canopylabs/orpheus-v1-english", active: true }, { id: "openai/gpt-oss-safeguard-20b", active: true }];
    expect(ids({ data }, "groq")).toEqual(["openai/gpt-oss-120b"]);
  });

  // Bug: another server's odd answer crashes the function, or offers an id the database refuses.
  it("other servers: ids alone are enough, odd rows are skipped, no list is null", () => {
    expect(ids([{ id: "a" }, { id: "a" }, null, "x", { id: 5 }, { id: " " }, { id: "y".repeat(101) }, { id: "models/b", name: 3, pricing: "free" }], "custom")).toEqual(["a", "models/b"]);
    expect(ids({ data: [] }, "custom")).toEqual([]);
    for (const bad of [null, "text", 5, {}, { data: "x" }, { error: "no" }]) expect(parseModelList(bad, "custom")).toBeNull();
  });
});

describe("choosing from the list", () => {
  const models: LlmModel[] = [{ id: "z-ai/glm-5.3:free", name: "GLM 5.3", free: true }, { id: "google/gemini-4-hydrogen", ends: "2027-01-28" }, { id: "google/gemini-helium" }];

  // Bug: the model in use is somewhere among 300 rows, so it looks as if nothing is chosen.
  it("puts the model in use first and finds words in any order", () => {
    expect(searchModels(models, "", "google/gemini-helium").map((m) => m.id)).toEqual(["google/gemini-helium", "z-ai/glm-5.3:free", "google/gemini-4-hydrogen"]);
    expect(searchModels(models, "5.3 GLM", "").map((m) => m.id)).toEqual(["z-ai/glm-5.3:free"]);
  });

  // Bug: a model missing from the list cannot be chosen; or search words get saved as a model.
  it("offers what was typed as an id, unless it is listed or cannot be one", () => {
    expect(typedModel(models, " gemini-next ")).toBe("gemini-next");
    expect(typedModel([], "gemini-next")).toBe("gemini-next");
    for (const q of ["", "google/gemini-helium", "gemini flash", "x".repeat(101)]) expect(typedModel(models, q)).toBeNull();
  });

  it("notes only what the list said", () => {
    expect(models.map(modelNote)).toEqual(["GLM 5.3 · Free", "Ends 2027-01-28", ""]);
  });
});
