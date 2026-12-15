import { describe, expect, it } from 'vitest';
import { nextMenuOpen, type MenuState } from './menuState.js';

const open: MenuState = { open: true, recentListOpen: false, dialogOpen: false };
const closed: MenuState = { ...open, open: false };

describe('nextMenuOpen', () => {
  it('the Menu button opens and closes the menu', () => {
    expect(nextMenuOpen(closed, { kind: 'toggle' })).toBe(true);
    expect(nextMenuOpen(open, { kind: 'toggle' })).toBe(false);
  });

  it('nothing but the Menu button opens a closed menu', () => {
    expect(nextMenuOpen(closed, { kind: 'escape' })).toBe(false);
    expect(nextMenuOpen(closed, { kind: 'backdrop' })).toBe(false);
    expect(nextMenuOpen(closed, { kind: 'layout', narrow: true })).toBe(false);
  });

  it('a press on the backdrop that ends closes it', () => {
    expect(nextMenuOpen(open, { kind: 'backdrop' })).toBe(false);
  });

  it('Escape closes it, unless the Open recent list or a dialog takes the key', () => {
    expect(nextMenuOpen(open, { kind: 'escape' })).toBe(false);
    expect(nextMenuOpen({ ...open, recentListOpen: true }, { kind: 'escape' })).toBe(true);
    expect(nextMenuOpen({ ...open, dialogOpen: true }, { kind: 'escape' })).toBe(true);
  });

  it('focus leaving for the page closes it, but not for a dialog opened from it', () => {
    expect(nextMenuOpen(open, { kind: 'focus-left', toDialog: false })).toBe(false);
    expect(nextMenuOpen(open, { kind: 'focus-left', toDialog: true })).toBe(true);
    // Focus returning from the dialog to the page while it closes.
    expect(nextMenuOpen({ ...open, dialogOpen: true }, { kind: 'focus-left', toDialog: false })).toBe(true);
  });

  it('a screen turning wide closes it, so it does not reappear when narrowed again', () => {
    expect(nextMenuOpen(open, { kind: 'layout', narrow: false })).toBe(false);
    expect(nextMenuOpen(open, { kind: 'layout', narrow: true })).toBe(true);
  });
});
