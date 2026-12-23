/**
 * WebMCP: herramientas que la página ofrece al asistente de IA del navegador.
 * API experimental (prueba de origen en Chrome, navegador integrado de la app
 * de escritorio de ChatGPT). Este es el único archivo que la conoce: si cambia,
 * solo hay que tocar aquí.
 *
 * https://developer.chrome.com/docs/ai/webmcp/imperative-api
 */

export interface AgentTool {
  name: string;
  description: string;
  /** JSON Schema de la entrada. */
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  /** Devuelve un valor serializable en JSON. La entrada no es fiable. */
  execute: (input: unknown) => Promise<unknown>;
}

interface ModelContext {
  registerTool: (tool: AgentTool, options: { signal: AbortSignal }) => unknown;
}

function getModelContext(): ModelContext | null {
  if (typeof document === 'undefined') return null;
  const candidate = (document as { modelContext?: Partial<ModelContext> }).modelContext;
  return typeof candidate?.registerTool === 'function' ? (candidate as ModelContext) : null;
}

/**
 * Registra las herramientas si el navegador lo admite y devuelve cómo
 * retirarlas. Es una mejora opcional: sin soporte, o si el registro falla, no
 * ocurre nada visible y copiar y pegar sigue funcionando.
 */
export function registerAgentTools(tools: readonly AgentTool[]): () => void {
  const context = getModelContext();
  if (context === null) return () => undefined;
  const controller = new AbortController();
  for (const tool of tools) {
    // Dentro de una función async para tratar igual un throw y un rechazo.
    const register = async (): Promise<void> => {
      await context.registerTool(tool, { signal: controller.signal });
    };
    register().catch(() => undefined);
  }
  return () => controller.abort();
}
