/** Lower-case and strip diacritics so "Ärger" matches "arger". ß is kept distinct on purpose. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Accusative reflexive pronouns by person (dative differs only for ich/du: mir/dir). */
export const REFLEXIVE_PRONOUNS = {
  ich: 'mich',
  du: 'dich',
  er_sie_es: 'sich',
  wir: 'uns',
  ihr: 'euch',
  sie_Sie: 'sich',
} as const;

