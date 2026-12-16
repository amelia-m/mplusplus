import { describe, expect, it } from 'vitest';
import { focusWhenEntriesGo } from './dropdown.js';

describe('focusWhenEntriesGo', () => {
  it('focus on an entry goes back to Open recent when the list closes itself or redraws', () => {
    expect(focusWhenEntriesGo('own', true)).toBe('button');
    expect(focusWhenEntriesGo('redraw', true)).toBe('button');
  });

  it('a press outside lets focus go where the press lands, never left on a hidden entry (regression: Enter could press a hidden Remove)', () => {
    expect(focusWhenEntriesGo('outside-press', true)).toBe('blur');
  });

  it('focus elsewhere is left alone', () => {
    expect(focusWhenEntriesGo('own', false)).toBe('none');
    expect(focusWhenEntriesGo('redraw', false)).toBe('none');
    expect(focusWhenEntriesGo('outside-press', false)).toBe('none');
  });
});
