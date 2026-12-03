import type { Dataset, DatasetSource } from '../../core/types';

/**
 * The only module that knows where the bundled JSON lives and what file it is.
 * Phase 6 swaps the import for the processed full dataset; nothing else changes.
 * Dynamic import keeps the data out of the main bundle chunk.
 */
export const bundledDatasetSource: DatasetSource = {
  async load(): Promise<Dataset> {
    const mod = await import('../sample/dataset.sample.json');
    return mod.default as unknown as Dataset;
  },
};

