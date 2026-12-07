/** The contact line's icons: thin black line drawings, the height of the text, left of each field. */
import type { ContactKind } from '../lib/resume';

const PATHS: Record<ContactKind | 'phone' | 'email', string> = {
  // an envelope
  email: 'M2.5 4.5h11v7h-11z M2.5 4.5 8 8.8l5.5-4.3',
  // a handset
  phone: 'M5.2 2.5 3.4 3.2c-.6.3-.9.9-.8 1.6.6 3.9 3.7 7 7.6 7.6.7.1 1.3-.2 1.6-.8l.7-1.8-2.6-1.4-1.2 1.2C7.1 9.8 6.2 8.9 5.6 7.3l1.2-1.2z',
  // "in" in a rounded square
  linkedin: 'M2.5 2.5h11v11h-11z M5.3 7v4 M5.3 5.2v.1 M7.7 11V7 M7.7 8.6c0-1 .8-1.6 1.7-1.6s1.6.6 1.6 1.6V11',
  // a globe
  website: 'M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z M2.5 8h11 M8 2.5c1.6 1.5 2.3 3.4 2.3 5.5S9.6 12 8 13.5 M8 2.5C6.4 4 5.7 5.9 5.7 8s.7 4 2.3 5.5',
  // a cat's head (GitHub's mark, simplified)
  github: 'M5.6 13.2v-1.6c-1.7.4-2.1-.8-2.1-.8 M10.4 13.2v-2c0-.6-.2-1-.5-1.3 1.6-.2 3-.8 3-3.3 0-.7-.2-1.3-.7-1.8.1-.4.1-1-.1-1.6 0 0-.6-.2-1.8.7a6.4 6.4 0 0 0-3.4 0C5.7 3 5.1 3.2 5.1 3.2c-.2.6-.2 1.2-.1 1.6-.5.5-.7 1.1-.7 1.8 0 2.5 1.4 3.1 3 3.3-.3.3-.5.7-.5 1.3v2',
  // a chain link
  other: 'M7 9a2.5 2.5 0 0 0 3.5 0l2-2A2.5 2.5 0 0 0 9 3.5l-.8.8 M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5l.8-.8',
};

export const ContactIcon = ({ kind }: { kind: ContactKind | 'phone' | 'email' }) => (
  <svg className="rs-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[kind]} />
  </svg>
);
