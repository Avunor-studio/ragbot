export interface FreeModelOption {
  id: string;
  name: string;
  contextLength: number;
}

export const DEFAULT_PRIMARY_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export const FAST_FREE_FALLBACK_CHAIN = [
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3.5-lightning:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "openrouter/free",
] as const;

const KNOWN_FAST_MODELS = new Set<string>(FAST_FREE_FALLBACK_CHAIN);
const UPSTREAM_TTFT_TIMEOUT_MS = 7500;
const FAILOVER_STATUSES = new Set([400, 404, 408, 429, 500, 502, 503, 504]);

const DEFAULT_MODEL: FreeModelOption = {
  id: DEFAULT_PRIMARY_MODEL,
  name: "NVIDIA Nemotron 3.5 Super VL Free (Fastest)",
  contextLength: 128000,
};

interface OpenRouterRawModel {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
}

/**
 * Validates that a model identifier is strictly restricted to the server-approved
 * free model allowlist, preventing clients from invoking arbitrary paid models.
 */
export function isAllowedFreeModel(model: string): boolean {
  const normalized = model.trim();
  if (!normalized || normalized.length > 120) return false;
  if (KNOWN_FAST_MODELS.has(normalized)) return true;

  const configuredDefault = process.env.OPENROUTER_DEFAULT_MODEL?.trim();
  if (
    configuredDefault &&
    normalized === configuredDefault &&
    (configuredDefault === "openrouter/free" || configuredDefault.endsWith(":free"))
  ) {
    return true;
  }

  return false;
}

export function resolveDefaultFreeModel(): string {
  const configured = process.env.OPENROUTER_DEFAULT_MODEL?.trim();
  if (configured && isAllowedFreeModel(configured)) {
    return configured;
  }
  return DEFAULT_PRIMARY_MODEL;
}

export async function fetchFreeModels(): Promise<FreeModelOption[]> {
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      next: { revalidate: 3600 },
      headers: {
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      return [DEFAULT_MODEL];
    }

    const payload = (await res.json()) as { data?: OpenRouterRawModel[] };
    const models = payload.data ?? [];

    const freeModels = models
      .filter((m) => {
        if (!m.id || m.id === "openrouter/free" || m.id === DEFAULT_PRIMARY_MODEL) return false;
        const isZeroCost = m.pricing?.prompt === "0" && m.pricing?.completion === "0";
        return m.id.endsWith(":free") || isZeroCost;
      })
      .slice(0, 25)
      .map((m) => ({
        id: m.id,
        name: m.name || m.id,
        contextLength: m.context_length ?? 32768,
      }));

    return [DEFAULT_MODEL, ...freeModels];
  } catch {
    return [DEFAULT_MODEL];
  }
}

export interface ChatTurnMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export class OpenRouterConfigError extends Error {}

export async function requestOpenRouterStream({
  model,
  messages,
  signal,
}: {
  model: string;
  messages: ChatTurnMessage[];
  signal?: AbortSignal;
}): Promise<{ response: Response; usedModel: string }> {
  const apiKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!apiKey || apiKey.includes("REPLACE_WITH")) {
    throw new OpenRouterConfigError(
      "OPENROUTER_API_KEY is not configured on the server. Add your OpenRouter API key to .env.local."
    );
  }

  const chosenModel = isAllowedFreeModel(model) ? model.trim() : resolveDefaultFreeModel();
  const siteUrl = process.env.APP_SITE_URL || "http://localhost:3000";
  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";

  const candidateModels = Array.from(new Set([chosenModel, ...FAST_FREE_FALLBACK_CHAIN]));

  const attemptModel = async (
    targetModel: string,
    includeReasoningDisable: boolean
  ): Promise<Response | null> => {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        throw new Error("Request aborted by client.");
      }
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TTFT_TIMEOUT_MS);

    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": siteUrl,
          "X-Title": `${collegeName} Chatbot`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages,
          stream: true,
          temperature: 0.2,
          max_tokens: 850,
          provider: { sort: "latency" },
          ...(includeReasoningDisable ? { reasoning: { enabled: false } } : {}),
        }),
      });

      if (!response.ok || !response.body) {
        clearTimeout(timeoutId);
        signal?.removeEventListener("abort", onExternalAbort);
        return response;
      }

      // Wait for the first stream chunk under the same TTFT timeout so stalled upstreams fail over quickly
      const reader = response.body.getReader();
      const firstChunk = await reader.read();
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onExternalAbort);

      // Treat an immediately empty 200 stream as a failed upstream so failover triggers
      if (firstChunk.done) {
        void reader.cancel().catch(() => {});
        return null;
      }

      const wrappedBody = new ReadableStream<Uint8Array>({
        start(streamController) {
          if (firstChunk.value) {
            streamController.enqueue(firstChunk.value);
          }
        },
        async pull(streamController) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              streamController.close();
              return;
            }
            if (value) {
              streamController.enqueue(value);
            }
          } catch (err) {
            streamController.error(err);
          }
        },
        cancel(reason) {
          return reader.cancel(reason);
        },
      });

      return new Response(wrappedBody, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onExternalAbort);
      throw err;
    }
  };

  let lastResponse: Response | null = null;
  let lastModel = chosenModel;
  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    if (signal?.aborted) {
      throw new Error("Request aborted by client.");
    }

    const targetModel = candidateModels[i];
    const hasMoreFallbacks = i < candidateModels.length - 1;

    try {
      let response = await attemptModel(targetModel, true);

      // Retry without `reasoning` if a configured default free model requires reasoning
      if (response && !response.ok && response.status === 400 && !KNOWN_FAST_MODELS.has(targetModel)) {
        void response.body?.cancel().catch(() => {});
        response = await attemptModel(targetModel, false);
      }

      if (!response) {
        lastModel = targetModel;
        lastError = new Error(`Model ${targetModel} returned an empty response stream.`);
        if (hasMoreFallbacks) continue;
        break;
      }

      if (response.ok) {
        return { response, usedModel: targetModel };
      }

      lastResponse = response;
      lastModel = targetModel;

      if (hasMoreFallbacks && FAILOVER_STATUSES.has(response.status)) {
        void response.body?.cancel().catch(() => {});
        continue;
      }

      return { response, usedModel: targetModel };
    } catch (err) {
      lastError = err;
      lastModel = targetModel;
      if (signal?.aborted) {
        throw err;
      }
      if (hasMoreFallbacks) {
        continue;
      }
    }
  }

  if (lastResponse) {
    return { response: lastResponse, usedModel: lastModel };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All OpenRouter fallback models timed out or failed.");
}
