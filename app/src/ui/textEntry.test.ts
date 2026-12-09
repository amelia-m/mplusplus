import { describe, expect, it } from 'vitest';
import { isTextEntry, type TextEntryTarget } from './textEntry.js';

describe('isTextEntry', () => {
  it.each<[string, TextEntryTarget, boolean]>([
    ['a text input', { tagName: 'INPUT', type: 'text' }, true],
    ['a number input', { tagName: 'INPUT', type: 'number' }, true],
    ['an input with no type', { tagName: 'INPUT' }, true],
    ['an input of an unknown type', { tagName: 'input', type: 'made-up' }, true],
    ['a range slider', { tagName: 'INPUT', type: 'range' }, false],
    ['a checkbox, in any case', { tagName: 'INPUT', type: 'CHECKBOX' }, false],
    ['a color picker', { tagName: 'INPUT', type: 'color' }, false],
    ['a textarea, lower-case tag', { tagName: 'textarea' }, true],
    ['a contenteditable div', { tagName: 'DIV', isContentEditable: true }, true],
    ['a plain div', { tagName: 'DIV' }, false],
    ['a button', { tagName: 'BUTTON' }, false],
    ['a select', { tagName: 'SELECT' }, false],
    ['a target with no tag', {}, false],
  ])('%s', (_name, target, expected) => {
    expect(isTextEntry(target)).toBe(expected);
  });
});
