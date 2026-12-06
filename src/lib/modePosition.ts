import { EditorView } from '@codemirror/view';
import MarkdownIt from 'markdown-it';
import { unpackMarkdown } from './markdown';

const parser = new MarkdownIt();

interface ViewLayout { scroller: HTMLElement; headings: number[]; sourceLines?: number[] }
export interface ModePosition { section: number; fraction: number; offset?: number; progress: number }

// All coordinates are relative to the scrolling content, including virtualized source lines.
function layout(pane: HTMLElement, source: EditorView | null, raw: string): ViewLayout | undefined {
  if (source) {
    const scroller = source.scrollDOM;
    const origin = source.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const { prefix, body } = unpackMarkdown(raw);
    const offset = prefix.split('\n').length;
    const sourceLines = parser.parse(body, {}).flatMap(token =>
      token.type === 'heading_open' && token.map ? [offset + token.map[0]] : []);
    const headings = sourceLines.map(position => {
      const line = source.state.doc.line(position);
      return origin + source.lineBlockAt(line.from).top;
    });
    return { scroller, headings, sourceLines };
  }
  const scroller = pane.querySelector<HTMLElement>('.editor-surface:not([hidden]) .document-scroll');
  if (!scroller) return;
  const origin = scroller.scrollTop - scroller.getBoundingClientRect().top;
  const headings = Array.from(scroller.querySelectorAll('.tiptap :is(h1,h2,h3,h4,h5,h6)'))
    .filter(el => !el.closest('[data-reader-embed], .reader-embed-body'))
    .map(el => el.getBoundingClientRect().top + origin);
  return { scroller, headings };
}

export function capturePosition(pane: HTMLElement, source: EditorView | null, raw: string): ModePosition | undefined {
  const view = layout(pane, source, raw);
  if (!view || !view.scroller.clientHeight) return;
  const { scroller, headings } = view;
  const top = scroller.scrollTop;
  const max = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
  const progress = top / max;
  if (top < 1) return { section: -1, fraction: 0, progress: 0 };
  const next = headings.findIndex(y => y >= top - 2);
  if (next >= 0 && headings[next] < top + scroller.clientHeight) {
    return { section: next, offset: headings[next] - top, fraction: 0, progress };
  }
  const section = (next < 0 ? headings.length : next) - 1;
  const start = headings[section] ?? 0;
  const end = headings[section + 1] ?? scroller.scrollHeight;
  return { section, fraction: (top - start) / Math.max(1, end - start), progress };
}

export function restorePosition(position: ModePosition, pane: HTMLElement, source: EditorView | null, raw: string) {
  const view = layout(pane, source, raw);
  if (!view) return;
  const { scroller, headings } = view;
  const { section, fraction, offset, progress } = position;
  const start = headings[section] ?? 0;
  const end = headings[section + 1] ?? scroller.scrollHeight;
  let top = progress * (scroller.scrollHeight - scroller.clientHeight);
  if (headings.length && section < headings.length) {
    top = offset === undefined ? start + fraction * (end - start) : start - offset;
  }
  if (source && offset !== undefined && headings[section] !== undefined) {
    const line = view.sourceLines![section];
    const pos = source.state.doc.line(line).from;
    source.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: Math.max(0, offset) }) });
  } else {
    scroller.scrollTo({ top, behavior: 'instant' });
  }
}
