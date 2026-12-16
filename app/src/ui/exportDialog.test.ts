import { describe, expect, it } from 'vitest';
import { DIALOG_HASH_CHARS, dialogValue, pdfProvenanceWarning } from './exportDialog.js';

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

describe('dialogValue', () => {
  const hash = 'a'.repeat(32) + 'b'.repeat(32);

  it('shortens the source hash to its first characters', () => {
    expect(dialogValue({ key: 'source-sha256', label: 'Source SHA-256', value: hash })).toBe(`${'a'.repeat(DIALOG_HASH_CHARS)}…`);
  });

  it('leaves every other value whole, however long', () => {
    expect(dialogValue({ key: 'display-names', label: 'Display names', value: hash })).toBe(hash);
    expect(dialogValue({ key: 'source-file', label: 'Source file', value: 'syn_sem.dgm' })).toBe('syn_sem.dgm');
  });
});
