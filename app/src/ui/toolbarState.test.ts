import { describe, expect, it } from 'vitest';
import { toolbarAvailability, type ToolbarInput } from './toolbarState.js';

const open: ToolbarInput = { hasDiagram: true, selectedNodes: 0, canUndo: false, canRedo: false };

describe('toolbarAvailability', () => {
  it('disables every diagram action before a file is open, saying why', () => {
    const a = toolbarAvailability({ ...open, hasDiagram: false, selectedNodes: 5, canUndo: true, canRedo: true });
    for (const reason of Object.values(a)) expect(reason).toBe('Open a diagram first.');
  });

  it('enables Align from two boxes and Distribute from three', () => {
    expect(toolbarAvailability({ ...open, selectedNodes: 1 }).align).not.toBeNull();
    expect(toolbarAvailability({ ...open, selectedNodes: 2 }).align).toBeNull();
    expect(toolbarAvailability({ ...open, selectedNodes: 2 }).distribute).not.toBeNull();
    expect(toolbarAvailability({ ...open, selectedNodes: 3 }).distribute).toBeNull();
  });

  it('keeps Rotate and Flip enabled with nothing selected, since they then turn the whole diagram', () => {
    expect(toolbarAvailability(open).arrange).toBeNull();
  });

  it('needs a selection for Select block, but not a factor (that case keeps its message)', () => {
    expect(toolbarAvailability(open).selectBlock).not.toBeNull();
    expect(toolbarAvailability({ ...open, selectedNodes: 1 }).selectBlock).toBeNull();
  });

  it('follows the undo history for Undo and Redo', () => {
    expect(toolbarAvailability(open).undo).toBe('Nothing to undo.');
    expect(toolbarAvailability(open).redo).toBe('Nothing to redo.');
    expect(toolbarAvailability({ ...open, canUndo: true, canRedo: true }).undo).toBeNull();
    expect(toolbarAvailability({ ...open, canUndo: true, canRedo: true }).redo).toBeNull();
  });

  it('keeps Re-run layout, Export and Fit enabled once a diagram is open', () => {
    const a = toolbarAvailability(open);
    expect([a.relayout, a.export, a.fit]).toEqual([null, null, null]);
  });
});
