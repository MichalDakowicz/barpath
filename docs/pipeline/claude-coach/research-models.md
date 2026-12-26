# Models and model lists, checked 2026-12-26

Sources: Google AI Studio docs (`https://aistudio.google.com/docs/` pricing, changelog, models, openai, terms, thought-signatures), OpenRouter and Groq API references. "Confirmed" means read on the official page.

## Gemini (confirmed unless noted)
| Id | Free tier | Status |
|---|---|---|
| `gemini-helium` (no "4") | yes | stable |
| `gemini-4-hydrogen` | yes | stable |
| `gemini-3.8-flash`, `gemini-3.6-flash` | yes | stable |
| `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | yes | stable, 3.1 ends 2027-05-07 |
| `gemini-3-flash-preview` | yes | preview |
| `gemini-4-carbon`, `gemini-4-neon` | no | stable |
| `gemini-3.1-pro-preview` | no | preview |

- `gemini-2.5-flash`, our preset, is answered by `gemini-3.5-flash-lite` since 2026-12-01.
- `gemini-flash-latest` exists; where it points and whether that is free was not found.
- Free limits per day are not published. A blog measured 20 a day for a Flash and 500 for a Flash-Lite model (September, older models). The coach uses several requests a turn, so the free tier can run out fast.
- Free-tier content may be used to improve Google's products and be read by people, except in the EEA, the UK and Switzerland.
- Streaming and tools work on `/v1beta/openai`. Do not send `temperature`, `top_p`, `top_k`. Leave `reasoning_effort` out; `none` fails on 3 and 4.
- `tool_calls[].extra_content.google.thought_signature` must go back unchanged, also when put together from a stream, or Gemini 3 and 4 answer 400. With parallel calls only the first has one.

## Lists
- Gemini: `GET /v1beta/openai/models` works; fields undocumented, ids may start with `models/`. No price or tool flag.
- OpenRouter: `id`, `name`, `context_length`, `pricing` (strings, free when prompt and completion are `"0"`), `supported_parameters` (filter `?supported_parameters=tools`), `architecture.output_modalities`, `expiration_date`.
- Groq: `id`, `active`, `context_window`, `owned_by`. No price or tool flag.
- Any other server: count on `id` only.
- Without a flag, leave out ids that contain embed, image, tts, transcribe, whisper, audio, live, veo, lyria, imagen, nano-banana, omni, genie, decision, orpheus, guard.

## New presets
- Gemini `gemini-helium`; OpenRouter `google/gemini-helium` (paid; `google/gemini-2.5-flash` seems gone); Groq `openai/gpt-oss-120b` (`llama-3.3-70b-versatile` ended for free and developer keys on 2026-08-16; no parallel tool calls, about 8K tokens a minute, which may be too little for the coach).

## Only a real key can tell
Contents and id form of Gemini's list, real free limits, where the signature sits in a stream, which tool schema words are refused.
