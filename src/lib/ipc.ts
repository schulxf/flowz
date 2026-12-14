import type { Commands, Events } from "./types";

type Args<K extends keyof Commands> = Commands[K]["args"];
type Result<K extends keyof Commands> = Commands[K]["result"];
export type Unlisten = () => void;

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

/** True inside the Tauri webview; false in a plain browser (mock backend). */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invoke<K extends keyof Commands>(
  cmd: K,
  ...args: Args<K> extends Record<string, never> ? [] : [Args<K>]
): Promise<Result<K>> {
  const payload = (args[0] ?? {}) as Record<string, unknown>;
  if (isTauri) {
    const core = await import("@tauri-apps/api/core");
    return core.invoke<Result<K>>(cmd, payload);
  }
  const mock = await import("./mock");
  return mock.mockInvoke(cmd, payload) as Promise<Result<K>>;
}

export async function listen<K extends keyof Events>(
  event: K,
  handler: (payload: Events[K]) => void,
): Promise<Unlisten> {
  if (isTauri) {
    const ev = await import("@tauri-apps/api/event");
    return ev.listen<Events[K]>(event, (e) => handler(e.payload));
  }
  const mock = await import("./mock");
  return mock.mockListen(event, handler as (p: unknown) => void);
}

/** Convert an unknown thrown value (Tauri rejects with strings) into a message. */
export function errorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}

export const windowControls = {
  async minimize() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().minimize();
  },
  async toggleMaximize() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().toggleMaximize();
  },
  /** Closing hides to the tray; Flowz keeps running in the background. */
  async hide() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().hide();
  },
  async isMaximized(): Promise<boolean> {
    if (!isTauri) return false;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    return getCurrentWindow().isMaximized();
  },
  async onResized(cb: () => void): Promise<Unlisten> {
    if (!isTauri) return () => {};
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    return getCurrentWindow().onResized(cb);
  },
};

export const autostart = {
  async isEnabled(): Promise<boolean> {
    if (!isTauri) return mockAutostart;
    const m = await import("@tauri-apps/plugin-autostart");
    return m.isEnabled();
  },
  async set(enabled: boolean): Promise<void> {
    if (!isTauri) {
      mockAutostart = enabled;
      return;
    }
    const m = await import("@tauri-apps/plugin-autostart");
    if (enabled) await m.enable();
    else await m.disable();
  },
};
let mockAutostart = true;
