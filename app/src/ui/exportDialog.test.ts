import { describe, expect, it } from 'vitest';
import { latestOnly, pdfProvenanceWarning } from './exportDialog.js';

describe('pdfProvenanceWarning', () => {
  it('warns for a PDF with the provenance block unticked', () => {
    expect(pdfProvenanceWarning('pdf', { showVisible: false })).toMatch(/no record of its source/);
  });

  it('says nothing for a PDF with the block shown', () => {
    expect(pdfProvenanceWarning('pdf', { showVisible: true })).toBeNull();
  });

  it('says nothing for SVG or PNG, which keep the record as metadata', () => {
    expect(pdfProvenanceWarning('svg', { showVisible: false })).toBeNull();
    expect(pdfProvenanceWarning('png', { showVisible: false })).toBeNull();
  });
});

describe('latestOnly', () => {
  /** A promise and the functions that settle it. */
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it('drops an older load that settles after a newer one (a slow first refresh overwrote the newer list)', async () => {
    const run = latestOnly();
    const shown: string[] = [];
    const first = deferred<string>();
    const second = deferred<string>();
    const a = run(first.promise, (v) => shown.push(v));
    const b = run(second.promise, (v) => shown.push(v));
    second.resolve('with file name');
    await b;
    first.resolve('without file name');
    await a;
    expect(shown).toEqual(['with file name']);
  });

  it('reports the latest load\'s error and drops an older one\'s', async () => {
    const run = latestOnly();
    const first = deferred<string>();
    const second = deferred<string>();
    const a = run(first.promise, () => {});
    const b = run(second.promise, () => {});
    first.reject(new Error('old'));
    second.reject(new Error('new'));
    await expect(a).resolves.toBeUndefined();
    await expect(b).rejects.toThrow('new');
  });
});