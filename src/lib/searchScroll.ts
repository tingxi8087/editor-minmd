// Scroll the hit into view from the innermost scroller out to the reading pane.
// Measure again after each scroll because it changes the range's screen coordinates.
export function revealSearchRange(range: Range, boundary: HTMLElement) {
  if (!boundary.contains(range.startContainer) || !boundary.contains(range.endContainer)) return;

  const ancestor = range.commonAncestorContainer;
  let element = ancestor instanceof Element ? ancestor : ancestor.parentElement;
  while (element) {
    if (element instanceof HTMLElement) revealWithin(element, range);
    if (element === boundary) break;
    element = element.parentElement;
  }
}

function revealWithin(element: HTMLElement, range: Range) {
  const style = getComputedStyle(element);
  const scrollable = /^(auto|scroll|overlay)$/;
  const vertical = element.scrollHeight > element.clientHeight && element.clientHeight > 0 && scrollable.test(style.overflowY);
  const horizontal = element.scrollWidth > element.clientWidth && element.clientWidth > 0 && scrollable.test(style.overflowX);
  if (!vertical && !horizontal) return;

  const hit = Array.from(range.getClientRects()).find(rect => rect.height > 0) ?? range.getBoundingClientRect();
  if (!hit.height) return;
  const box = element.getBoundingClientRect();
  const top = box.top + element.clientTop;
  const left = box.left + element.clientLeft;
  const bottom = top + element.clientHeight;
  const right = left + element.clientWidth;
  const margin = 8;
  let dx = 0;
  let dy = 0;
  if (vertical && (hit.top < top + margin || hit.bottom > bottom - margin)) {
    dy = hit.height > element.clientHeight - 2 * margin
      ? hit.top - top - margin
      : hit.top - top + (hit.height - element.clientHeight) / 2;
  }
  if (horizontal) {
    if (hit.left < left + margin || hit.width > element.clientWidth - 2 * margin) dx = hit.left - left - margin;
    else if (hit.right > right - margin) dx = hit.right - right + margin;
  }
  if (dx || dy) element.scrollBy({ left: dx, top: dy, behavior: 'instant' });
}
