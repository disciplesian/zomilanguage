import { useSyncExternalStore } from 'react';
import { DocumentError, translateNextSection, type SectionResult } from '@/lib/documents';

/**
 * Translates documents section by section in the background of the app,
 * so progress continues while the person moves between screens. The server
 * keeps every finished section, so a closed app resumes where it stopped.
 */

export interface RunState {
  running: boolean;
  sectionsDone: number;
  sectionCount: number;
  error: string | null;
  /** Bumped whenever a section finishes, so readers refetch. */
  version: number;
}

const states = new Map<string, RunState>();
const listeners = new Set<() => void>();
let snapshot: Record<string, RunState> = {};

function emit(): void {
  snapshot = Object.fromEntries(states);
  for (const l of listeners) l();
}

function set(id: string, patch: Partial<RunState>): void {
  const prev = states.get(id) ?? { running: false, sectionsDone: 0, sectionCount: 0, error: null, version: 0 };
  states.set(id, { ...prev, ...patch });
  emit();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts (or resumes) translating a document. Safe to call twice. */
export function runDocument(
  id: string,
  getToken: () => Promise<string | null>,
  known?: { sectionsDone: number; sectionCount: number },
  onSection?: (result: SectionResult) => void
): void {
  if (states.get(id)?.running) return;
  set(id, { running: true, error: null, ...(known ?? {}) });
  void (async () => {
    let failures = 0;
    for (;;) {
      const token = await getToken();
      if (!token) {
        set(id, { running: false, error: 'Sign in to translate documents.' });
        return;
      }
      try {
        const res = await translateNextSection(token, id);
        failures = 0;
        if (res.index === null || res.index === undefined) {
          set(id, { running: false, sectionsDone: res.sectionsDone ?? 0, sectionCount: res.sectionCount ?? 0 });
          return;
        }
        const prev = states.get(id);
        set(id, {
          sectionsDone: res.sectionsDone ?? (prev?.sectionsDone ?? 0) + 1,
          sectionCount: res.sectionCount ?? prev?.sectionCount ?? 0,
          version: (prev?.version ?? 0) + 1,
        });
        onSection?.(res);
        if (res.status === 'done') {
          set(id, { running: false });
          return;
        }
      } catch (err) {
        const e = err instanceof DocumentError ? err : null;
        failures += 1;
        const retryable = !e || e.code === 'busy' || e.code === 'rate_limited' || e.code === 'section_failed' || e.code === 'offline' || e.status >= 500;
        if (!retryable || failures >= 4) {
          set(id, { running: false, error: e?.message ?? 'Translation stopped. Try again.' });
          return;
        }
        await wait(1500 * failures * failures);
      }
    }
  })();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useDocumentRuns(): Record<string, RunState> {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
