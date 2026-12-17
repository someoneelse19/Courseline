// Canvas's history, kept in this browser and synced a page at a time (lib/canvasHistory.ts explains why). Not a
// useQuery: the read takes many requests over a long while, shows as it goes and survives a closed tab.

import { useEffect, useSyncExternalStore } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { draftOwner } from '../../lib/editorHtml';
import { EMPTY_RECORD, loadRecord, saveRecord, syncHistory, type HistoryRecord } from '../../lib/canvasHistory';

export interface CanvasHistorySync {
  record: HistoryRecord;
  /** Canvas is being read now. */
  syncing: boolean;
  error: Error | null;
}

/** One sync per account at a time, however many screens ask; what it has read so far, for them all. */
const syncs = new Map<string, { snap: CanvasHistorySync; listeners: Set<() => void> }>();

function entry(owner: string) {
  let e = syncs.get(owner);
  if (!e) syncs.set(owner, (e = { snap: { record: loadRecord(owner), syncing: false, error: null }, listeners: new Set() }));
  return e;
}

const IDLE: CanvasHistorySync = { record: EMPTY_RECORD, syncing: false, error: null };

/**
 * Canvas's history for Settings → Canvas account: the saved record at once, then brought up to date while a screen
 * shows it (only what is new, once the first full read is done); it stops after the page in flight once none does.
 * Token mode only; without a token, nothing.
 */
export function useCanvasHistorySync(): CanvasHistorySync {
  const api = useApi();
  const { baseUrl, user, source } = useAuth();
  const owner = source === 'token' && user ? draftOwner(baseUrl, user.id) : null;
  const snap = useSyncExternalStore(
    (listener) => {
      if (!owner) return () => {};
      const e = entry(owner);
      e.listeners.add(listener);
      return () => e.listeners.delete(listener);
    },
    () => (owner ? entry(owner).snap : IDLE),
  );

  useEffect(() => {
    if (!owner) return;
    const e = entry(owner);
    if (e.snap.syncing) return;
    const set = (part: Partial<CanvasHistorySync>) => {
      e.snap = { ...e.snap, ...part };
      e.listeners.forEach((l) => l());
    };
    set({ syncing: true, error: null });
    syncHistory(
      e.snap.record,
      (next) => api.getHistoryPage(next),
      (record) => {
        saveRecord(owner, record);
        set({ record });
      },
      { stopped: () => e.listeners.size === 0 },
    ).then(
      () => set({ syncing: false }),
      (err: unknown) => set({ syncing: false, error: err instanceof Error ? err : new Error(String(err)) }),
    );
  }, [owner, api]);

  return snap;
}
