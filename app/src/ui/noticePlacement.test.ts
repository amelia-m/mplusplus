import { describe, expect, it } from 'vitest';
import { noticePlace } from './noticePlacement.js';

describe('noticePlace', () => {
  it('shows a plain note as the toast on a narrow screen', () => {
    expect(noticePlace('opened', false, true)).toBe('toast');
  });

  it('keeps warnings and notices with a button in the bar', () => {
    expect(noticePlace('opened', true, true)).toBe('bar');
    expect(noticePlace('restored', false, true)).toBe('bar');
    expect(noticePlace('offer', false, true)).toBe('bar');
  });

  it('keeps every notice in the bar on a wide screen', () => {
    expect(noticePlace('opened', false, false)).toBe('bar');
  });
});
