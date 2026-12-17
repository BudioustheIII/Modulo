/**
 * Project lifecycle: new / open / save / save as / close, recent projects,
 * autosave and crash recovery. The .modulo format is a versioned JSON envelope.
 */
import { DEFAULT_SETTINGS, createEmptyProject } from "@/core/model/factory";
import { FORMAT_VERSION, type Project, type ProjectFile } from "@/core/model/types";
import * as platform from "@/platform";
import { toast } from "@/ui/toast";
import { buildStarterProject } from "@/core/templates/starter";
import { closeProjectState, get, isDirty, openProjectState, set, useEditor } from "./editor";

export function serialize(project: Project): string {
  const file: ProjectFile = {
    format: "modulo",
    version: FORMAT_VERSION,
    app: "Modulo 0.1.0",
    savedAt: Date.now(),
    project: { ...project, updatedAt: Date.now() },
  };
  return JSON.stringify(file);
}

/** Parses and migrates a project file to the current format version. */
export function deserialize(contents: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(contents);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const file = raw as Partial<ProjectFile>;
  if (file.format !== "modulo") throw new Error("This is not a Modulo project file.");
  if (typeof file.version !== "number") throw new Error("The project file has no version.");
  if (file.version > FORMAT_VERSION) throw new Error(`Saved by a newer Modulo (format v${file.version}).`);
  const p = file.project as Project;
  if (!p || typeof p !== "object" || !p.elements || !p.rootId || !p.elements[p.rootId]) {
    throw new Error("The project file is damaged: missing page.");
  }
  // Future migrations go here: if (file.version < 2) { ... }
  return {
    ...p,
    settings: { ...DEFAULT_SETTINGS, ...p.settings },
    assets: p.assets ?? {},
    graph: { nodes: p.graph?.nodes ?? [], edges: p.graph?.edges ?? [] },
  };
}

async function confirmDiscard(): Promise<boolean> {
  if (!isDirty()) return true;
  return platform.confirmDialog(
    `“${get().project?.name}” has unsaved changes. Discard them?`,
    "Unsaved changes",
    "Discard",
  );
}

export async function newProject(name: string, template: "blank" | "starter") {
  if (!(await confirmDiscard())) return;
  const project = template === "starter" ? buildStarterProject(name) : createEmptyProject(name);
  openProjectState(project, null, false);
}

export async function openProjectAt(path: string) {
  if (!(await confirmDiscard())) return;
  try {
    const contents = await platform.readProjectFile(path);
    const project = deserialize(contents);
    openProjectState(project, path, true);
    await platform.pushRecent(path, project.name);
    await platform.clearRecovery();
  } catch (err) {
    toast(`Could not open project: ${err instanceof Error ? err.message : String(err)}`, "error");
    if (String(err).includes("Cannot open")) await platform.removeRecent(path);
  }
}

export async function openProjectDialog() {
  if (platform.isTauri) {
    const path = await platform.pickOpenPath();
    if (path) await openProjectAt(path);
    return;
  }
  if (!(await confirmDiscard())) return;
  const f = await platform.browserOpenFile();
  if (!f) return;
  try {
    openProjectState(deserialize(f.contents), null, true);
  } catch (err) {
    toast(`Could not open project: ${err instanceof Error ? err.message : String(err)}`, "error");
  }
}

async function writeTo(path: string, project: Project): Promise<boolean> {
  set({ saveState: "saving" });
  try {
    await platform.writeProjectFile(path, serialize(project));
    set({ savedRef: project, filePath: path, saveState: "idle", lastSavedAt: Date.now() });
    await platform.pushRecent(path, project.name);
    await platform.clearRecovery();
    return true;
  } catch (err) {
    set({ saveState: "error" });
    toast(`Save failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    return false;
  }
}

export async function saveProject(): Promise<boolean> {
  const { project, filePath } = get();
  if (!project) return false;
  if (!filePath) return saveProjectAs();
  return writeTo(filePath, project);
}

export async function saveProjectAs(): Promise<boolean> {
  const { project } = get();
  if (!project) return false;
  if (!platform.isTauri) {
    platform.browserDownload(`${project.name}.modulo`, serialize(project));
    set({ savedRef: project, lastSavedAt: Date.now() });
    return true;
  }
  const path = await platform.pickSavePath(project.name);
  if (!path) return false;
  return writeTo(path, project);
}

export async function closeProject(): Promise<boolean> {
  if (!(await confirmDiscard())) return false;
  closeProjectState();
  await platform.clearRecovery();
  return true;
}

// ───────────────────────────── Autosave & recovery

let recoveryTimer: ReturnType<typeof setTimeout> | null = null;
let autosaveTimer: ReturnType<typeof setInterval> | null = null;

export function startPersistenceLoop() {
  let lastProject: Project | null = null;
  const unsub = useEditor.subscribe(() => {
    const s = get();
    if (s.project === lastProject) return;
    lastProject = s.project;
    if (!s.project || !isDirty(s)) return;
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => {
      const cur = get();
      if (cur.project && isDirty(cur) && !cur.txBase) void platform.writeRecovery(serialize(cur.project)).catch(() => {});
    }, 2500);
  });

  const schedule = () => {
    if (autosaveTimer) clearInterval(autosaveTimer);
    const secs = Math.max(10, get().prefs.autosaveSeconds);
    autosaveTimer = setInterval(() => {
      const s = get();
      if (!s.prefs.autosave || !s.filePath || !s.project || !isDirty(s) || s.txBase || s.saveState === "saving") return;
      void writeTo(s.filePath, s.project);
    }, secs * 1000);
  };
  schedule();
  let lastSecs = get().prefs.autosaveSeconds;
  const unsubPrefs = useEditor.subscribe(() => {
    const secs = get().prefs.autosaveSeconds;
    if (secs !== lastSecs) {
      lastSecs = secs;
      schedule();
    }
  });

  return () => {
    unsub();
    unsubPrefs();
    if (autosaveTimer) clearInterval(autosaveTimer);
    if (recoveryTimer) clearTimeout(recoveryTimer);
  };
}


export async function recoverProject(contents: string) {
  try {
    const project = deserialize(contents);
    openProjectState(project, null, false);
    toast("Recovered unsaved project", "success");
  } catch (err) {
    toast(`Recovery failed: ${err instanceof Error ? err.message : String(err)}`, "error");
  }
}
