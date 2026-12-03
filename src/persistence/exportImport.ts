import type { ProgressRepository } from '../core/repositories';
import { PROGRESS_SCHEMA_VERSION, type UserProgress } from '../core/types';

const FORMAT = 'verbquest-progress';

export interface ProgressExport {
  format: typeof FORMAT;
  schemaVersion: number;
  exportedAt: string;
  progress: UserProgress;
}

export async function exportProgress(repo: ProgressRepository, now: Date = new Date()): Promise<string> {
  const payload: ProgressExport = {
    format: FORMAT,
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    progress: await repo.getProgress(),
  };
  return JSON.stringify(payload, null, 2);
}

export class ProgressImportError extends Error {}

/** Parses and validates an export, then replaces current progress. Throws ProgressImportError on bad input. */
export async function importProgress(repo: ProgressRepository, json: string): Promise<UserProgress> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new ProgressImportError('File is not valid JSON.');
  }
  if (typeof data !== 'object' || data === null) throw new ProgressImportError('Unexpected file contents.');
  const payload = data as Partial<ProgressExport>;
  if (payload.format !== FORMAT) throw new ProgressImportError('This is not a VerbQuest progress export.');
  if (typeof payload.schemaVersion !== 'number' || payload.schemaVersion > PROGRESS_SCHEMA_VERSION) {
    throw new ProgressImportError('Export was created by a newer version of VerbQuest.');
  }
  const p = payload.progress;
  if (
    !p ||
    typeof p.xp !== 'number' ||
    !Array.isArray(p.unlockedTopicIds) ||
    !Array.isArray(p.completedTopicIds) ||
    typeof p.verbStats !== 'object' ||
    p.verbStats === null ||
    !Array.isArray(p.gameHistory)
  ) {
    throw new ProgressImportError('Progress data is missing required fields.');
  }
  // Future schema migrations go here, keyed on payload.schemaVersion.
  return repo.replaceProgress(p);
}

