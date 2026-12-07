import { env } from "./env.ts";
import { generateSummary as run, mockProvider, type AiInput, type AiProvider } from "./ai-core.ts";
export { PROMPT_VERSION } from "./ai-core.ts";

const anthropic = (): AiProvider => ({
  name: "anthropic", model: env().ANTHROPIC_MODEL,
  async complete(system, user) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(45_000),
      headers: { "content-type": "application/json", "x-api-key": env().ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: env().ANTHROPIC_MODEL, max_tokens: 700, system, messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`AI provider HTTP ${res.status}`);
    return ((await res.json()) as any).content?.map((c: any) => c.text ?? "").join("") ?? "";
  },
});

const gemini = (): AiProvider => ({
  name: "gemini", model: env().GEMINI_MODEL,
  async complete(system, user) {
    const e = env();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(e.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(e.GEMINI_API_KEY!)}`;
    const res = await fetch(url, {
      method: "POST", signal: AbortSignal.timeout(45_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini provider HTTP ${res.status}`);
    const data = await res.json() as any;
    return data?.candidates?.[0]?.content?.parts?.map((part: any) => part.text ?? "").join("") ?? "";
  },
});

export const getAiProvider = (): AiProvider => {
  const provider = env().AI_PROVIDER;
  return provider === "anthropic" ? anthropic() : provider === "gemini" ? gemini() : mockProvider();
};
export const generateSummary = (input: AiInput) => run(input, getAiProvider());
