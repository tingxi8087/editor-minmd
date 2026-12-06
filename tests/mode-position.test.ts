// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { capturePosition, restorePosition } from '../src/lib/modePosition';

function pane(scrollHeight: number, scrollTop: number, headingTop?: number) {
  const panel = document.createElement('section');
  panel.innerHTML = '<div class="editor-surface" hidden><div class="document-scroll"></div></div>' +
    '<div class="editor-surface"><div class="document-scroll"><article class="tiptap"></article></div></div>';
  const scroller = panel.querySelectorAll<HTMLElement>('.document-scroll')[1];
  Object.defineProperties(scroller, { clientHeight: { value: 300 }, scrollHeight: { value: scrollHeight } });
  scroller.scrollTop = scrollTop;
  scroller.scrollTo = vi.fn();
  if (headingTop !== undefined) {
    const title = document.createElement('h2');
    title.getBoundingClientRect = () => new DOMRect(0, headingTop, 80, 30);
    scroller.firstElementChild!.append(title);
  }
  return { panel, scroller };
}

it('restores a visible heading at the same offset in the active surface', () => {
  const before = pane(2000, 560, 40);
  const after = pane(3200, 0, 970);
  const position = capturePosition(before.panel, null, '')!;
  restorePosition(position, after.panel, null, '');
  expect(after.scroller.scrollTo).toHaveBeenCalledWith({ top: 930, behavior: 'instant' });
});

it('uses scroll progress when a document has no headings', () => {
  const before = pane(1500, 600);
  const after = pane(2300, 0);
  restorePosition(capturePosition(before.panel, null, '')!, after.panel, null, '');
  expect(after.scroller.scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: 'instant' });
});
