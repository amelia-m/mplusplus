import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { corpusFiles } from './corpus.js';

describe('corpusFiles', () => {
  it('throws on a folder with no .dgm files, so corpus loops cannot pass with zero tests (empty dgm/ passed)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mplusplus-corpus-'));
    try {
      writeFileSync(join(dir, 'notes.txt'), '');
      expect(() => corpusFiles(dir)).toThrow(/No \.dgm fixtures/);
      writeFileSync(join(dir, 'a.dgm'), '');
      expect(corpusFiles(dir)).toEqual(['a.dgm']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
