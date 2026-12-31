// The actions of a row in a list: past its end, and shown by swiping it to the start, by a long press, or by the context menu (a right click, or
// the menu key). One row at a time shows its actions; a press anywhere else puts them away.

/** The milliseconds of a long press, and the pixels that a finger may wander before it is a swipe or a scroll */
const LONG = 500;
const SLACK = 10;

let open: (() => void) | null = null; // puts away the actions that are shown

export function withActions(item: HTMLElement, row: HTMLElement, actions: HTMLElement): void {
  let start: { x: number; y: number; from: number; id: number } | null = null;
  let timer = 0;
  let isSwiping = false;
  let isUsed = false; // the press did something else than a tap, so its click does nothing
  const width = () => actions.offsetWidth;
  // [x]: how far the finger has pulled them in, from nothing to minus their width. The row stays, so that its name is still read.
  const move = (x: number) => { actions.style.translate = `${width() + x}px 0`; };
  const put = (isOpen: boolean) => {
    if (isOpen && open !== close) open?.();
    open = isOpen ? close : open === close ? null : open;
    item.classList.toggle('open', isOpen);
    move(isOpen ? -width() : 0);
  };
  const close = () => put(false);
  const press = () => {
    isUsed = true;
    put(true);
    navigator.vibrate?.(10);
  };
  const end = () => {
    clearTimeout(timer);
    start = null;
    isSwiping = false;
    item.classList.remove('swiping');
  };

  item.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    start = { x: event.clientX, y: event.clientY, from: item.classList.contains('open') ? -width() : 0, id: event.pointerId };
    timer = window.setTimeout(press, LONG);
  });
  item.addEventListener('pointermove', (event) => {
    if (!start || event.pointerId !== start.id) return;
    const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
    if (!isSwiping) {
      if (Math.hypot(dx, dy) < SLACK) return;
      clearTimeout(timer);
      if (Math.abs(dy) >= Math.abs(dx)) { start = null; return; } // (a scroll)
      isSwiping = isUsed = true;
      item.classList.add('swiping');
      item.setPointerCapture(start.id);
    }
    move(Math.max(-width(), Math.min(0, start.from + dx)));
  });
  item.addEventListener('pointerup', (event) => {
    if (start && isSwiping) put(start.from + event.clientX - start.x < -width() / 2);
    // A tap on a row that shows its actions puts them away, and does nothing else. (Right after a swipe, a browser may give a tap no click.)
    else if (start?.from && !isUsed && row.contains(event.target as Node)) { isUsed = true; close(); }
    end();
  });
  item.addEventListener('pointercancel', () => {
    if (isSwiping) put(item.classList.contains('open'));
    end();
  });
  // The click of a press that was used goes no further, wherever it lands: after a long press, an action is under the finger. A click on a row
  // that shows its actions puts them away.
  item.addEventListener('pointerdown', () => { isUsed = false; }, { capture: true });
  item.addEventListener('keydown', () => { isUsed = false; }, { capture: true });
  item.addEventListener('click', (event) => {
    const isOnRow = row.contains(event.target as Node);
    if (!isUsed && !(isOnRow && item.classList.contains('open'))) return;
    event.stopPropagation();
    if (!isUsed) close();
    isUsed = false;
  }, { capture: true });
  row.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    clearTimeout(timer);
    put(true);
    // (by the keyboard, there is no pointer that could reach them)
    if (event.button !== 2 && !start) actions.querySelector('button')?.focus();
    else isUsed = start !== null;
  });
  item.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !item.classList.contains('open')) return;
    event.stopPropagation(); // (the editor stays)
    close();
    row.focus();
  });
}

document.addEventListener('pointerdown', (event) => {
  if (open && !(event.target as Element).closest?.('.components li.open, #opened li.open')) open();
}, { capture: true });
