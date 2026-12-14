// A snapshot's records, looked up by kind and course.
import type { CapturedRecord, Snapshot } from '../bridge';
import { asArray, type Obj } from './objects';

/** What the Files page loaded folder by folder (kind folderContents; older captures are kind "other" with that route). */
export function folderListings(records: readonly CapturedRecord[]): CapturedRecord[] {
  return records.filter((r) => r.kind === 'folderContents' || (r.kind === 'other' && r.route === 'GET /folders/:id/all'));
}

/** The most recently captured record, in one pass (snapshots hold thousands; no copy, no sort). */
export function newestRecord(records: readonly CapturedRecord[]): CapturedRecord | undefined {
  let newest: CapturedRecord | undefined;
  for (const r of records) if (!newest || r.capturedAt > newest.capturedAt) newest = r;
  return newest;
}

/** The Canvas host to work with: the address saved in the extension, else wherever the newest capture came from. */
export function snapshotHost(snapshot: Snapshot): string | null {
  return snapshot.canvasHost ?? newestRecord(snapshot.records)?.host ?? null;
}

/** One place that knows how to find things in a snapshot. Built once per snapshot: use datasetOf(). */
class Dataset {
  // Per kind, oldest first: sorted once here instead of on every lookup.
  private byKind = new Map<string, CapturedRecord[]>();

  constructor(readonly snapshot: Snapshot) {
    for (const r of snapshot.records) {
      const list = this.byKind.get(r.kind) ?? [];
      list.push(r);
      this.byKind.set(r.kind, list);
    }
    for (const list of this.byKind.values()) list.sort((a, b) => a.capturedAt - b.capturedAt);
  }

  /** Oldest first. Always a fresh array, so callers may reverse or change it. */
  of(kind: string, courseId?: number): CapturedRecord[] {
    const list = this.byKind.get(kind) ?? [];
    return courseId === undefined ? list.slice() : list.filter((r) => r.courseId === courseId);
  }

  /** Every item from every captured page of a list (paged lists are saved one page per record). */
  items(kind: string, courseId?: number): Obj[] {
    return this.of(kind, courseId).flatMap((r) => asArray(r.body));
  }

  /** Newest capture first, for picking one record ("the current submission"), where `of` is oldest first for merging. */
  newestFirst(kind: string, courseId?: number): CapturedRecord[] {
    return this.of(kind, courseId).reverse();
  }

  newest(kind: string, courseId?: number): CapturedRecord | undefined {
    const list = this.byKind.get(kind) ?? [];
    if (courseId === undefined) return list.at(-1);
    for (let i = list.length - 1; i >= 0; i--) if (list[i].courseId === courseId) return list[i];
    return undefined;
  }

  get host(): string | null {
    return newestRecord(this.snapshot.records)?.host ?? null;
  }
}

// Snapshots are never changed once loaded, so each is indexed (grouped by kind and sorted) once, however many helpers
// and screens read it.
const datasets = new WeakMap<Snapshot, Dataset>();
export function datasetOf(snapshot: Snapshot): Dataset {
  let ds = datasets.get(snapshot);
  if (!ds) datasets.set(snapshot, (ds = new Dataset(snapshot)));
  return ds;
}

/** Newest capture of anything, or null. */
export function lastUpdatedAt(snapshot: Snapshot): number | null {
  return newestRecord(snapshot.records)?.capturedAt ?? null;
}

export function baseUrlOf(snapshot: Snapshot): string | null {
  const host = datasetOf(snapshot).host;
  return host ? `https://${host}` : null;
}

/**
 * The snapshot without the responses that failed their shape check (`rejectedAs`): they are kept for diagnosis only,
 * and the popup tells the student they were not used, so no reader (by kind, by route or by id) may see them.
 */
const usableBySnapshot = new WeakMap<Snapshot, Snapshot>();
export function usableSnapshot(snapshot: Snapshot): Snapshot {
  let out = usableBySnapshot.get(snapshot);
  if (!out) {
    out = snapshot.records.some((r) => r.rejectedAs) ? { ...snapshot, records: snapshot.records.filter((r) => !r.rejectedAs) } : snapshot;
    usableBySnapshot.set(snapshot, out);
  }
  return out;
}
