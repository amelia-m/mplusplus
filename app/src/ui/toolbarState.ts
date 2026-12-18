/**
 * Which toolbar buttons can act now, and what a disabled one needs, so a
 * button that would do nothing is disabled with a reason instead of doing
 * nothing silently (design review 2026-12-15, finding 6). `ui/toolbar.ts`
 * applies it after every change of the store or the undo history.
 */

export interface ToolbarInput {
  hasDiagram: boolean;
  selectedNodes: number;
  canUndo: boolean;
  canRedo: boolean;
}

export type ToolbarAction = 'align' | 'distribute' | 'arrange' | 'selectBlock' | 'undo' | 'redo' | 'relayout' | 'export' | 'fit';

/** For each action, null when it can act, else what it needs (the disabled button's title). */
export type ToolbarAvailability = Record<ToolbarAction, string | null>;

const NO_DIAGRAM = 'Open a diagram first.';

export function toolbarAvailability(input: ToolbarInput): ToolbarAvailability {
  if (!input.hasDiagram) {
    return {
      align: NO_DIAGRAM,
      distribute: NO_DIAGRAM,
      arrange: NO_DIAGRAM,
      selectBlock: NO_DIAGRAM,
      undo: NO_DIAGRAM,
      redo: NO_DIAGRAM,
      relayout: NO_DIAGRAM,
      export: NO_DIAGRAM,
      fit: NO_DIAGRAM,
    };
  }
  return {
    align: input.selectedNodes >= 2 ? null : 'Select two or more boxes to align them.',
    distribute: input.selectedNodes >= 3 ? null : 'Select three or more boxes to space them evenly.',
    // With nothing selected, Rotate and Flip turn the whole diagram.
    arrange: null,
    // A selection without a factor still gets Select block's own message.
    selectBlock: input.selectedNodes > 0 ? null : 'Select a factor (an ellipse) first.',
    undo: input.canUndo ? null : 'Nothing to undo.',
    redo: input.canRedo ? null : 'Nothing to redo.',
    relayout: null,
    export: null,
    fit: null,
  };
}
