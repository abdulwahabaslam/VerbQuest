/** The landing page's sections, in page order: the header menu and the footer both link to them. */
export const SECTIONS = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'verb-changes', label: 'Verb changes' },
  { id: 'your-data', label: 'Your data' },
  { id: 'faq', label: 'FAQ' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
