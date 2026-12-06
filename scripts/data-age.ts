/** `npm run dev` warns when shared/data/courses.json (mod names, AU and prerequisites from NUSMods)
 * is more than a week old, so it is refreshed with `npm run update-data`. */
import { statSync } from 'node:fs';
import type { Plugin } from 'vite';

const DAY = 864e5;

/** The warning for a file last written at `modified`, or null when it is a week old or newer. */
export const dataAgeWarning = (modified: number, now = Date.now(), maxDays = 7): string | null => {
  const days = Math.floor((now - modified) / DAY);
  return days > maxDays ? `shared/data/courses.json is ${days} days old. Run "npm run update-data" for NUSMods' latest modules.` : null;
};

export const dataAge = (file: string): Plugin => ({
  name: 'moderated-data-age',
  apply: 'serve',
  configureServer(server) {
    let modified: number;
    try { modified = statSync(file).mtimeMs; } catch { return; }
    const warning = dataAgeWarning(modified);
    if (warning) server.config.logger.warn(`\n  ⚠ ${warning}\n`);
  },
});
