/**
 * Derives the two files the app downloads from the pipeline's output, src/data/processed/dataset.json:
 * - dataset-index.json: metadata, topics and verb summaries (VERB_SUMMARY_FIELDS); every page needs it.
 * - dataset-details.json: the rest of each verb, keyed by verb id; loaded only for games and verb pages.
 * Both go to src/data/generated/ (git-ignored). Runs before `dev` and `build`; never edit the output by hand.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { splitDataset, type Dataset } from '../src/core/types';

const root = new URL('../', import.meta.url);
const dataset: Dataset = JSON.parse(readFileSync(new URL('src/data/processed/dataset.json', root), 'utf8'));
const { index, details } = splitDataset(dataset);

const out = new URL('src/data/generated/', root);
mkdirSync(out, { recursive: true });
const write = (name: string, value: unknown) => {
  const json = JSON.stringify(value);
  writeFileSync(new URL(name, out), json);
  return `${name} ${(json.length / 1024).toFixed(0)} KB`;
};
console.log(`split ${dataset.verbs.length} verbs: ${write('dataset-index.json', index)}, ${write('dataset-details.json', details)}`);
