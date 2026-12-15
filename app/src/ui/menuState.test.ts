import { describe, expect, it } from 'vitest';
import { BACKDROP_HIDDEN, backdropStep, nextMenuOpen, type BackdropInput, type BackdropState, type MenuState } from './menuState.js';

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

  it('the canvas showing something new (a diagram opened or fitted) closes it', () => {
    expect(nextMenuOpen(open, { kind: 'canvas-changed' })).toBe(false);
  });

  it('a screen turning wide closes it, so it does not reappear when narrowed again', () => {
    expect(nextMenuOpen(open, { kind: 'layout', narrow: false })).toBe(false);
    expect(nextMenuOpen(open, { kind: 'layout', narrow: true })).toBe(true);
  });
});

/** Runs `inputs` from `state`, returning the last step and every closeMenu asked for. */
function run(state: BackdropState, ...inputs: BackdropInput[]) {
  let last = { state, closeMenu: false, timer: 'keep' as 'arm' | 'clear' | 'keep' };
  const closes: boolean[] = [];
  for (const input of inputs) {
    last = backdropStep(last.state, input);
    closes.push(last.closeMenu);
  }
  return { ...last, closes };
}

describe('backdropStep', () => {
  const opened = backdropStep(BACKDROP_HIDDEN, { kind: 'menu-opened' }).state;
  const press = (pointerId = 1, onBackdrop = true, mainButton = true, primary = true): BackdropInput => ({
    kind: 'press',
    pointerId,
    onBackdrop,
    mainButton,
    primary,
  });
  const release = (pointerId = 1, onBackdrop = true): BackdropInput => ({ kind: 'release', pointerId, onBackdrop });

  it('shows the backdrop with the menu, and hides it at once when the menu closes another way', () => {
    expect(opened).toEqual({ shown: true, menuOpen: true, presses: [] });
    expect(backdropStep(opened, { kind: 'menu-closed' })).toEqual({ state: BACKDROP_HIDDEN, closeMenu: false, timer: 'clear' });
  });

  it('a tap closes the menu on release, then keeps the backdrop until the click reaches it', () => {
    const tapped = run(opened, press(), release());
    expect(tapped.closeMenu).toBe(true);
    expect(tapped.state.shown).toBe(true);
    expect(tapped.timer).toBe('arm');
    const clicked = backdropStep(tapped.state, { kind: 'click-on-backdrop' });
    expect(clicked).toEqual({ state: BACKDROP_HIDDEN, closeMenu: false, timer: 'clear' });
  });

  it('with no click, the backdrop goes when the linger ends', () => {
    const swiped = run(opened, press(), { kind: 'cancel', pointerId: 1 });
    expect(swiped.closeMenu).toBe(true);
    expect(swiped.timer).toBe('arm');
    expect(backdropStep(swiped.state, { kind: 'linger-elapsed' }).state).toEqual(BACKDROP_HIDDEN);
  });

  it('a press held on the backdrop during the linger keeps it until that press ends (regression: hidden under a held finger)', () => {
    const held = run(opened, press(1), release(1), press(2));
    expect(held.timer).toBe('clear');
    expect(backdropStep(held.state, { kind: 'linger-elapsed' }).state.shown).toBe(true);
    const ended = backdropStep(held.state, release(2));
    expect(ended.closeMenu).toBe(false);
    expect(ended.timer).toBe('arm');
  });

  it('a press begun in the menu and released over the backdrop does not close it', () => {
    expect(run(opened, press(1, false), release(1, true)).closes).toEqual([false, false]);
  });

  it('a press on the backdrop dragged off before release does not close it, and leaves nothing behind (regression: a stale mouse press closed the menu later)', () => {
    const draggedOff = run(opened, press(1), release(1, false));
    expect(draggedOff.closes).toEqual([false, false]);
    expect(draggedOff.state).toEqual(opened);
    expect(draggedOff.timer).toBe('keep');
    // The same pointer later pressed in the menu and released over the backdrop.
    expect(run(draggedOff.state, press(1, false), release(1, true)).closeMenu).toBe(false);
  });

  it('a press with another button does not close it', () => {
    expect(run(opened, press(1, true, false), release(1)).closes).toEqual([false, false]);
  });

  it('a click that reaches the backdrop with the menu still open closes it', () => {
    expect(backdropStep(opened, { kind: 'click-on-backdrop' })).toEqual({ state: BACKDROP_HIDDEN, closeMenu: true, timer: 'clear' });
  });

  it('a click while another finger is held closes the menu but keeps the backdrop', () => {
    const step = run(opened, press(2), { kind: 'click-on-backdrop' });
    expect(step.closeMenu).toBe(true);
    expect(step.state).toEqual({ shown: true, menuOpen: false, presses: [2] });
  });

  it('a press whose end never arrived is forgotten at the next gesture (regression: an unseen backdrop stayed over the page)', () => {
    // Press 1 lost its release; press 2 starts a new gesture and ends.
    const tapped = run(opened, press(1), press(2), release(2));
    expect(tapped.closeMenu).toBe(true);
    expect(tapped.state.presses).toEqual([]);
    expect(tapped.timer).toBe('arm');
    expect(backdropStep(tapped.state, { kind: 'linger-elapsed' }).state).toEqual(BACKDROP_HIDDEN);
    // With the menu already closed and press 1 lost, a tap elsewhere frees the backdrop too.
    const stuck: BackdropState = { shown: true, menuOpen: false, presses: [1] };
    expect(backdropStep(stuck, press(3, false))).toEqual({ state: { shown: true, menuOpen: false, presses: [] }, closeMenu: false, timer: 'arm' });
  });

  it('the menu closing another way while a press is held keeps the backdrop until it ends (regression: hidden under the finger)', () => {
    const held = run(opened, press(1), { kind: 'menu-closed' });
    expect(held.state).toEqual({ shown: true, menuOpen: false, presses: [1] });
    const lifted = backdropStep(held.state, release(1));
    expect(lifted.closeMenu).toBe(false);
    expect(lifted.timer).toBe('arm');
  });

  it('nothing happens on a hidden backdrop', () => {
    expect(run(BACKDROP_HIDDEN, press(), release(), { kind: 'click-on-backdrop' }, { kind: 'linger-elapsed' }).state).toEqual(BACKDROP_HIDDEN);
    expect(run(BACKDROP_HIDDEN, press(), release()).closes).toEqual([false, false]);
  });
});
