import type { ProgressRepository } from '../core/repositories';
import { ProgressDataError, parseProgress } from '../core/progress';
import { PROGRESS_SCHEMA_VERSION, type UserProgress } from '../core/types';
import { createEmptyProgress } from './LocalProgressRepository';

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

/**
 * Parses and validates an export, migrates it to the current schema, then replaces current progress.
 * Uses the same checks as progress loaded from the cloud. Throws ProgressImportError on bad input.
 */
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
  let progress: UserProgress;
  try {
    progress = parseProgress(payload.progress, payload.schemaVersion, createEmptyProgress([]));
  } catch (e) {
    if (e instanceof ProgressDataError) {
      throw new ProgressImportError(
        e.code === 'newer-schema' ? 'Export was created by a newer version of VerbQuest.' : e.message,
      );
    }
    throw e;
  }
  return repo.replaceProgress(progress);
}
