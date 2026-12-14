// Supabase Edge Function: Free 384-dim text embeddings using built-in gte-small
// Deploy with: supabase functions deploy embed --no-verify-jwt --project-ref <ref>

declare const Supabase: {
  ai: {
    Session: new (model: string) => {
      run: (
        input: string,
        options?: { mean_pool?: boolean; normalize?: boolean }
      ) => Promise<number[]>;
    };
  };
};

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

const model = new Supabase.ai.Session("gte-small");

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Verify caller presents a valid Supabase key or custom EMBED_SHARED_SECRET
  const allowedSecrets = [
    Deno.env.get("EMBED_SHARED_SECRET"),
    Deno.env.get("SUPABASE_ANON_KEY"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  if (allowedSecrets.length > 0) {
    const authHeader = req.headers.get("authorization") || "";
    const apiKeyHeader = (req.headers.get("apikey") || "").trim();
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const matched = allowedSecrets.some(
      (secret) => token === secret || apiKeyHeader === secret
    );
    if (!matched) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  try {
    const body = (await req.json()) as { input?: string; inputs?: string[] };

    if (Array.isArray(body.inputs)) {
      const bounded = body.inputs
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 20)
        .map((s) => s.trim().slice(0, 1500));

      const embeddings: number[][] = [];
      for (const text of bounded) {
        const vector = await model.run(text, { mean_pool: true, normalize: true });
        embeddings.push(Array.from(vector));
      }

      return new Response(JSON.stringify({ embeddings }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const input = typeof body.input === "string" ? body.input.trim().slice(0, 1500) : "";
    if (!input) {
      return new Response(JSON.stringify({ error: "Missing input text" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const embedding = await model.run(input, { mean_pool: true, normalize: true });
    return new Response(JSON.stringify({ embedding: Array.from(embedding) }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Embedding generation failed";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
