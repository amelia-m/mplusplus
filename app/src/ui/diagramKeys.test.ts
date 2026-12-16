import { describe, expect, it } from 'vitest';
import { classifyDiagramKey, diagramDescription, nudgePositions, NUDGE_SHIFT_STEP, NUDGE_STEP, type DiagramKeyEvent } from './diagramKeys.js';

const key = (k: string, mods: Partial<DiagramKeyEvent> = {}): DiagramKeyEvent => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});
const body = { tagName: 'BODY' };
const button = { tagName: 'BUTTON' };
const boxes = { nodes: 2, edges: 0 };
const none = { nodes: 0, edges: 0 };

describe('classifyDiagramKey', () => {
  it('Escape clears a selection, and does nothing without one', () => {
    expect(classifyDiagramKey(key('Escape'), body, boxes)).toEqual({ kind: 'clear-selection' });
    expect(classifyDiagramKey(key('Escape'), body, { nodes: 0, edges: 1 })).toEqual({ kind: 'clear-selection' });
    expect(classifyDiagramKey(key('Escape'), body, none)).toEqual({ kind: 'none' });
  });

  it('the arrows nudge the selection, Shift by the larger step', () => {
    expect(classifyDiagramKey(key('ArrowRight'), body, boxes)).toEqual({ kind: 'nudge', dx: NUDGE_STEP, dy: 0 });
    expect(classifyDiagramKey(key('ArrowUp', { shiftKey: true }), button, boxes)).toEqual({
      kind: 'nudge',
      dx: 0,
      dy: -NUDGE_SHIFT_STEP,
    });
    expect(classifyDiagramKey(key('ArrowLeft'), body, none)).toEqual({ kind: 'none' });
    // Only boxes move: an edge alone does not.
    expect(classifyDiagramKey(key('ArrowLeft'), body, { nodes: 0, edges: 1 })).toEqual({ kind: 'none' });
  });

  it('a focused form control keeps the arrows: a slider, a select, a number box', () => {
    for (const target of [{ tagName: 'INPUT', type: 'range' }, { tagName: 'SELECT' }, { tagName: 'INPUT', type: 'number' }]) {
      expect(classifyDiagramKey(key('ArrowRight'), target, boxes)).toEqual({ kind: 'none' });
    }
  });

  it('Ctrl or Cmd+A selects all, except in a text field', () => {
    expect(classifyDiagramKey(key('a', { ctrlKey: true }), body, none)).toEqual({ kind: 'select-all' });
    expect(classifyDiagramKey(key('A', { metaKey: true }), button, none)).toEqual({ kind: 'select-all' });
    expect(classifyDiagramKey(key('a', { ctrlKey: true }), { tagName: 'INPUT', type: 'text' }, none)).toEqual({ kind: 'none' });
  });

  it('a text field keeps Escape too, and Alt or Ctrl with other keys does nothing', () => {
    expect(classifyDiagramKey(key('Escape'), { tagName: 'INPUT', type: 'text' }, boxes)).toEqual({ kind: 'none' });
    expect(classifyDiagramKey(key('ArrowRight', { altKey: true }), body, boxes)).toEqual({ kind: 'none' });
    expect(classifyDiagramKey(key('ArrowRight', { ctrlKey: true }), body, boxes)).toEqual({ kind: 'none' });
    expect(classifyDiagramKey(key('a', { ctrlKey: true, shiftKey: true }), body, boxes)).toEqual({ kind: 'none' });
  });
});

describe('nudgePositions', () => {
  it('moves each selected box by the step and leaves out ids without a position', () => {
    const positions = { a: { x: 10, y: 20, w: 5 }, b: { x: 0, y: 0, w: 5 } };
    expect(nudgePositions(positions, ['a', 'gone'], 1, -10)).toEqual({ a: { x: 11, y: 10, w: 5 } });
  });
});

describe('diagramDescription', () => {
  it('names the file and counts what is drawn', () => {
    expect(diagramDescription('syn_sem.dgm', 17, 19)).toBe('Diagram of syn_sem.dgm: 17 variables, 19 paths');
    expect(diagramDescription('one.dgm', 1, 1)).toBe('Diagram of one.dgm: 1 variable, 1 path');
  });

  it('says when nothing is open', () => {
    expect(diagramDescription(null, 0, 0)).toBe('Diagram canvas: no diagram open');
  });
});
