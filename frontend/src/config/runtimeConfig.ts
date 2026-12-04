interface RuntimeConfig {
  api_base: string
  ws_base: string
  http_port: number
}

const isTauriEnv =
  typeof window !== "undefined" && Boolean((window as any).__TAURI__?.core?.invoke)

let tauriMode = false
let resolvedApiBase = import.meta.env.VITE_API_BASE_URL || "/api"
let resolvedWsBase = ""

export function isDesktopApp(): boolean {
  return tauriMode || isTauriEnv
}

export function getApiBase(): string {
  return resolvedApiBase
}

export function getWsBase(): string {
  if (resolvedWsBase) return resolvedWsBase
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
  return `${protocol}//${window.location.host}/api`
}

async function waitForBackendHealth(apiBase: string, timeoutMs = 35000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${apiBase}/health`, { cache: "no-store" })
      if (res.ok) return
    } catch {
      // Sidecar still booting; retry shortly
    }
    await new Promise((r) => setTimeout(r, 250))
  }
}

/**
 * Discovers dynamic local backend ports from Tauri's `get_runtime_config` command
 * when running inside the packaged desktop application, and waits for `/health`.
 */
export async function initRuntimeConfig(): Promise<void> {
  try {
    const tauriInvoke = (window as any)?.__TAURI__?.core?.invoke
    if (typeof tauriInvoke !== "function") return

    tauriMode = true
    const cfg = await Promise.race<RuntimeConfig | null>([
      tauriInvoke("get_runtime_config"),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ])

    if (cfg && cfg.api_base && cfg.ws_base) {
      resolvedApiBase = cfg.api_base
      resolvedWsBase = cfg.ws_base
      await waitForBackendHealth(resolvedApiBase)
    }
  } catch (err) {
    console.warn("[runtimeConfig] Falling back to default endpoints:", err)
  }
}
