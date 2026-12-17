/**
 * Platform bridge. In the desktop app everything goes through the Rust
 * backend; when running in a plain browser (development) it falls back to
 * downloads, file inputs and localStorage so the editor stays usable.
 */
import { invoke } from "@tauri-apps/api/core";
import type { ExportFile } from "@/core/codegen/site";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface RecentProject {
  path: string;
  name: string;
  openedAt: number;
}

export interface ExportResult {
  dir: string;
  files: number;
  bytes: number;
  entry: string;
}

const MODULO_FILTER = [{ name: "Modulo project", extensions: ["modulo"] }];

// ───────────────────────────── Dialogs

export async function pickOpenPath(): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({ multiple: false, directory: false, filters: MODULO_FILTER, title: "Open project" });
  return typeof res === "string" ? res : null;
}

export async function pickSavePath(defaultName: string): Promise<string | null> {
  if (!isTauri) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const res = await save({ defaultPath: `${defaultName}.modulo`, filters: MODULO_FILTER, title: "Save project" });
  if (!res) return null;
  return res.toLowerCase().endsWith(".modulo") ? res : `${res}.modulo`;
}

export async function pickDirectory(title: string): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({ directory: true, multiple: false, title });
  return typeof res === "string" ? res : null;
}

export async function confirmDialog(message: string, title = "Modulo", okLabel = "OK"): Promise<boolean> {
  if (!isTauri) return window.confirm(message);
  const { ask } = await import("@tauri-apps/plugin-dialog");
  return ask(message, { title, kind: "warning", okLabel, cancelLabel: "Cancel" });
}

// ───────────────────────────── Project files

export async function readProjectFile(path: string): Promise<string> {
  return invoke<string>("project_read", { path });
}

export async function writeProjectFile(path: string, contents: string): Promise<void> {
  await invoke("project_write", { path, contents });
}

/** Browser fallback: let the user pick a .modulo file. */
export function browserOpenFile(): Promise<{ name: string; contents: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".modulo,application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, contents: await f.text() } : null);
    };
    input.click();
  });
}

export function browserDownload(name: string, contents: string, mime = "application/json") {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────────────────────────── Recent projects

const RECENT_KEY = "modulo.recent";

export async function listRecent(): Promise<RecentProject[]> {
  if (isTauri) return invoke<RecentProject[]>("recent_list");
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export async function pushRecent(path: string, name: string): Promise<void> {
  if (isTauri) {
    await invoke("recent_push", { path, name });
    return;
  }
  const list = (await listRecent()).filter((r) => r.path !== path);
  list.unshift({ path, name, openedAt: Date.now() });
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12)));
}

export async function removeRecent(path: string): Promise<void> {
  if (isTauri) {
    await invoke("recent_remove", { path });
    return;
  }
  const list = (await listRecent()).filter((r) => r.path !== path);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

// ───────────────────────────── Recovery (crash safety)

const RECOVERY_KEY = "modulo.recovery";

export async function writeRecovery(contents: string): Promise<void> {
  if (isTauri) await invoke("recovery_write", { contents });
  else {
    try {
      localStorage.setItem(RECOVERY_KEY, contents);
    } catch {
      /* quota exceeded: recovery is best-effort in the browser */
    }
  }
}

export async function readRecovery(): Promise<string | null> {
  if (isTauri) return invoke<string | null>("recovery_read");
  return localStorage.getItem(RECOVERY_KEY);
}

export async function clearRecovery(): Promise<void> {
  if (isTauri) await invoke("recovery_clear");
  else localStorage.removeItem(RECOVERY_KEY);
}

export async function startupFile(): Promise<string | null> {
  if (!isTauri) return null;
  return invoke<string | null>("startup_file");
}

// ───────────────────────────── Export & preview

export async function exportSite(dir: string, files: ExportFile[]): Promise<ExportResult> {
  return invoke<ExportResult>("export_site", { dir, files });
}

export async function openInBrowser(html: string): Promise<void> {
  if (!isTauri) {
    const w = window.open("", "_blank");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    }
    return;
  }
  const path = await invoke<string>("write_preview", { html });
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await openPath(path);
}

export async function revealPath(path: string): Promise<void> {
  if (!isTauri) return;
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}

export async function openPathExternal(path: string): Promise<void> {
  if (!isTauri) return;
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await openPath(path);
}

// ───────────────────────────── Window

export async function appWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function dirName(path: string): string {
  const parts = path.split(/[\\/]/);
  parts.pop();
  return parts.join(path.includes("\\") ? "\\" : "/");
}
