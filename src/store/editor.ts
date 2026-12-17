/**
 * Editor state: the open project, undo history, selection and UI state.
 * Project mutations go through `mutate`, which records history with immer
 * structural sharing so snapshots are cheap.
 */
import { create } from "zustand";
import { produce, type Draft } from "immer";
import type { Breakpoint, Project } from "@/core/model/types";
import type { Subtree } from "@/core/model/tree";

export type Workspace = "design" | "nodes";
export type LeftTab = "elements" | "layers" | "assets";

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Prefs {
  snapToGrid: boolean;
  showGrid: boolean;
  guides: boolean;
  autosave: boolean;
  autosaveSeconds: number;
}

const PREFS_KEY = "modulo.prefs";
const DEFAULT_PREFS: Prefs = { snapToGrid: true, showGrid: true, guides: true, autosave: true, autosaveSeconds: 30 };

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
  } catch {
    return DEFAULT_PREFS;
  }
}

export type Dialog = null | "export" | "settings" | "new";

export interface EditorState {
  project: Project | null;
  filePath: string | null;
  /** Project reference at the last save; dirty = project !== savedRef. */
  savedRef: Project | null;
  saveState: "idle" | "saving" | "error";
  lastSavedAt: number | null;

  past: Project[];
  future: Project[];
  txBase: Project | null;
  lastKey: string | null;
  lastTime: number;

  selection: string[];
  hovered: string | null;
  editingText: string | null;
  nodeSelection: string[];
  clipboard: Subtree | null;

  workspace: Workspace;
  breakpoint: Breakpoint;
  hoverState: boolean;
  leftTab: LeftTab;
  leftOpen: boolean;
  rightOpen: boolean;
  viewport: Viewport;
  fitRequest: number;
  previewOpen: boolean;
  dialog: Dialog;
  prefs: Prefs;
}

export const useEditor = create<EditorState>(() => ({
  project: null,
  filePath: null,
  savedRef: null,
  saveState: "idle",
  lastSavedAt: null,
  past: [],
  future: [],
  txBase: null,
  lastKey: null,
  lastTime: 0,
  selection: [],
  hovered: null,
  editingText: null,
  nodeSelection: [],
  clipboard: null,
  workspace: "design",
  breakpoint: "desktop",
  hoverState: false,
  leftTab: "elements",
  leftOpen: true,
  rightOpen: true,
  viewport: { x: 0, y: 0, zoom: 1 },
  fitRequest: 0,
  previewOpen: false,
  dialog: null,
  prefs: loadPrefs(),
}));

const HISTORY_LIMIT = 200;
const COALESCE_MS = 1200;

export const get = () => useEditor.getState();
export const set = useEditor.setState;

export interface MutateOptions {
  /** Consecutive edits with the same key within a short window merge into one undo step. */
  key?: string;
  /** Inside a begin/commit transaction: no history entry is recorded. */
  transient?: boolean;
}

export function mutate(recipe: (draft: Draft<Project>) => void, opts: MutateOptions = {}) {
  const s = get();
  if (!s.project) return;
  const next = produce(s.project, recipe);
  if (next === s.project) return;
  if (opts.transient || s.txBase) {
    set({ project: next });
    return;
  }
  const now = performance.now();
  const coalesce = !!opts.key && opts.key === s.lastKey && now - s.lastTime < COALESCE_MS;
  set({
    project: next,
    past: coalesce ? s.past : [...s.past.slice(-HISTORY_LIMIT + 1), s.project],
    future: [],
    lastKey: opts.key ?? null,
    lastTime: now,
  });
}

/** Starts a gesture (drag, scrub): edits until `commit` form one undo step. */
export function begin() {
  const s = get();
  if (s.project && !s.txBase) set({ txBase: s.project });
}

export function commit() {
  const s = get();
  if (!s.txBase) return;
  if (s.project && s.project !== s.txBase) {
    set({ past: [...s.past.slice(-HISTORY_LIMIT + 1), s.txBase], future: [], txBase: null, lastKey: null });
  } else set({ txBase: null });
}

export function cancel() {
  const s = get();
  if (s.txBase) set({ project: s.txBase, txBase: null });
}

function pruneSelection(p: Project, ids: string[]) {
  return ids.filter((id) => p.elements[id]);
}

export function undo() {
  const s = get();
  if (!s.project || !s.past.length || s.txBase) return;
  const prev = s.past[s.past.length - 1];
  set({
    project: prev,
    past: s.past.slice(0, -1),
    future: [s.project, ...s.future],
    lastKey: null,
    selection: pruneSelection(prev, s.selection),
    editingText: null,
  });
}

export function redo() {
  const s = get();
  if (!s.project || !s.future.length || s.txBase) return;
  const next = s.future[0];
  set({
    project: next,
    past: [...s.past, s.project],
    future: s.future.slice(1),
    lastKey: null,
    selection: pruneSelection(next, s.selection),
    editingText: null,
  });
}

export function setPrefs(patch: Partial<Prefs>) {
  const prefs = { ...get().prefs, ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  set({ prefs });
}

export function isDirty(s: EditorState = get()) {
  return !!s.project && s.project !== s.savedRef;
}

export function openProjectState(project: Project, filePath: string | null, saved: boolean) {
  set({
    project,
    filePath,
    savedRef: saved ? project : null,
    saveState: "idle",
    lastSavedAt: saved ? Date.now() : null,
    past: [],
    future: [],
    txBase: null,
    lastKey: null,
    selection: [],
    hovered: null,
    editingText: null,
    nodeSelection: [],
    workspace: "design",
    breakpoint: "desktop",
    hoverState: false,
    fitRequest: get().fitRequest + 1,
    previewOpen: false,
    dialog: null,
  });
}

export function closeProjectState() {
  set({
    project: null,
    filePath: null,
    savedRef: null,
    past: [],
    future: [],
    selection: [],
    nodeSelection: [],
    previewOpen: false,
    dialog: null,
  });
}
