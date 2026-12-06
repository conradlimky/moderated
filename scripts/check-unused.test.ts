import { describe, expect, it } from 'vitest';
import { findUnused } from './check-unused';

describe('check-unused', () => {
  it('finds files nothing imports and exports nothing else names', () => {
    const r = findUnused({
      '/a/main.tsx': "import { used } from './lib/used';\nused();",
      '/a/lib/used.ts': 'export const used = () => helper();\nexport const helper = () => 1;\nexport const dead = 2;',
      '/a/lib/orphan.ts': 'export const x = 1;',
      '/a/lib/testOnly.ts': 'export const t = 1;',
      '/a/lib/used.test.ts': "import { t } from './testOnly';\nt;",
    });
    expect(r.files.map((f) => [f.file, f.testsOnly])).toEqual([['/a/lib/orphan.ts', false], ['/a/lib/testOnly.ts', true]]);
    expect(r.exports.map((e) => [e.name, e.inFile, e.tests])).toEqual([['helper', 1, 0], ['dead', 0, 0], ['x', 0, 0], ['t', 0, 2]]);
  });

  it("counts a folder's index file as imported by the folder's name", () => {
    const r = findUnused({
      '/a/main.tsx': "import { b } from './ui';\nb;",
      '/a/ui/index.ts': "export * from './b';",
      '/a/ui/b.ts': 'export const b = 1;',
      '/a/other/index.ts': 'export const o = 1;',
    });
    expect(r.files.map((f) => f.file)).toEqual(['/a/other/index.ts']);
  });
});
