/**
 * Reserved Cloudflare Pages Function endpoint for Phase 2 Server-Side AI Integration.
 *
 * Security Principle:
 * - No LLM API keys are ever bundled into the client frontend.
 * - In Phase 2, secrets (e.g., AI_PROVIDER_API_KEY) will be injected exclusively
 *   via Cloudflare Pages Environment Variables / Secrets on the server side.
 * - Phase 1 runs purely in Local Deterministic Simulation Mode.
 */

export interface CloudflareFunctionContext {
  request: Request;
  env: Record<string, string | undefined>;
}

export async function onRequestPost(context: CloudflareFunctionContext): Promise<Response> {
  const { env } = context;

  if (!env.AI_PROVIDER_API_KEY) {
    return new Response(
      JSON.stringify({
        ok: false,
        mode: 'local_simulation_required',
        message:
          'Phase 1 prototype does not connect to paid cloud LLM APIs. Configure server-side AI_PROVIDER_API_KEY in Cloudflare Pages Secrets during Phase 2.',
      }),
      {
        status: 501,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      },
    );
  }

  return new Response(
    JSON.stringify({
      ok: false,
      mode: 'reserved_stub',
      message: 'Server-side AI orchestrator endpoint is reserved for Phase 2 implementation.',
    }),
    {
      status: 501,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    },
  );
}
