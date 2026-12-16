/**
 * The Help dialog (design review 2026-12-15, finding 18): the gestures,
 * keys and rules that were only in hover titles, which show neither on a
 * touch screen nor on keyboard focus. Opened from the toolbar's View group.
 * Keep it in step with what the code does: `render/interaction.ts`
 * (selection), `render/zoom.ts` (view), `ui/diagramKeys.ts` and
 * `ui/historyKeys.ts` (keys), `render/arrange.ts` (Rotate and Flip).
 */

interface HelpSection {
  title: string;
  items: string[];
}

const HELP: HelpSection[] = [
  {
    title: 'Open',
    items: [
      'Drop a .dgm or .out file anywhere on the page, or use File > Open file.',
      'Drop a .out onto an open diagram to add its p-values; Undo takes them off.',
      'File > Demos opens an example; File > Open recent opens a diagram this browser kept.',
    ],
  },
  {
    title: 'Look around',
    items: [
      'Scroll to pan; Ctrl or Cmd + scroll, or pinch, to zoom; drag with the middle button, or two fingers, to pan.',
      'The buttons in the canvas corner zoom out and in; the percentage goes to 100%; Fit shows the whole diagram.',
    ],
  },
  {
    title: 'Select',
    items: [
      'Click a box or a path to select it; Shift+click adds it, or takes a selected one out.',
      'Drag on empty canvas to select every box in the rectangle; Shift keeps the selection you had.',
      'Escape clears the selection; Ctrl or Cmd + A selects every box.',
      'The inspector shows the style of what is selected, and changes it.',
    ],
  },
  {
    title: 'Move and arrange',
    items: [
      'Drag a box to move it; the selected boxes move together.',
      'The arrow keys nudge the selected boxes; Shift moves them further.',
      'Align needs two or more boxes; Distribute needs three or more.',
      'Rotate and Flip turn the selected boxes, else the ends of the selected paths, else the whole diagram.',
      'Select block adds everything the selected factors measure.',
    ],
  },
  {
    title: 'Undo and keep',
    items: [
      'Ctrl or Cmd + Z undoes; Ctrl or Cmd + Shift + Z, or Ctrl or Cmd + Y, redoes.',
      'Your changes are kept in this browser as you work; nothing leaves it.',
      'Export saves the diagram as SVG or PNG, or prints it (Save as PDF), with where it came from.',
    ],
  },
];

/** Open the Help dialog (one at a time); Escape or Close closes it. */
export function openHelpDialog(): void {
  document.querySelector('dialog.help-dialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'help-dialog';
  dialog.setAttribute('aria-labelledby', 'help-title');
  const heading = document.createElement('h2');
  heading.id = 'help-title';
  heading.textContent = 'Help';
  dialog.append(heading);
  for (const section of HELP) {
    const h = document.createElement('h3');
    h.textContent = section.title;
    const list = document.createElement('ul');
    for (const item of section.items) {
      const li = document.createElement('li');
      li.textContent = item;
      list.append(li);
    }
    dialog.append(h, list);
  }
  const buttons = document.createElement('div');
  buttons.className = 'export-buttons';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-primary';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  buttons.append(close);
  dialog.append(buttons);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
