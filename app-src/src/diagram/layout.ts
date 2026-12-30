// Where to put the labels on the screen, each beside what it names, so that they do not cover each other: of eight places around its anchor a
// label takes the one with the least in its way. It keeps the side that it had unless another is clearly better, so that labels do not jump
// back and forth while the model moves. As in the iPhone app. Points of the screen, with y down.

export interface Placed { id: string; x: number; y: number; width: number; height: number }

/** Up and to the right first */
const SIDES = [[1, -1], [1, 0], [1, 1], [0, -1], [0, 1], [-1, -1], [-1, 0], [-1, 1]] as const;
const CLEARANCE = 8;

type Box = { x: number; y: number; width: number; height: number };
const shared = (a: Box, b: Box) => {
  const x = (a.width + b.width) / 2 - Math.abs(a.x - b.x);
  const y = (a.height + b.height) / 2 - Math.abs(a.y - b.y);
  return x > 0 && y > 0 ? Math.min(x, a.width, b.width) * Math.min(y, a.height, b.height) : 0;
};

/** The center of a label on one side of its anchor */
function beside({ x, y, width, height }: Placed, side: number): Box {
  const [dx, dy] = SIDES[side]!;
  const clear = dx && dy ? CLEARANCE * Math.SQRT1_2 : CLEARANCE;
  // (at the corners at least a line above or below the one at the side, so that three fit there)
  const up = dx && dy ? Math.max(height / 2 + clear, height) : height / 2 + clear;
  return { x: x + dx * (width / 2 + clear), y: y + dy * up, width, height };
}

/** [items] are at their anchors, and the first of them choose first. [sides] is what each had, and is brought up to date. */
export function place(items: Placed[], sides: Map<string, number>): Map<string, { x: number; y: number }> {
  const taken: Box[] = [];
  const chosen = new Map<string, number>();
  const centers = new Map<string, { x: number; y: number }>();
  for (const item of items) {
    let best = 0;
    let least = Infinity;
    SIDES.forEach((_, side) => {
      const box = beside(item, side);
      const area = Math.max(item.width * item.height, 1);
      let cost = 0.02 * side + taken.reduce((sum, other) => sum + shared(box, other) / area, 0);
      // Not over what another label names
      for (const other of items) if (other !== item && shared(box, { x: other.x, y: other.y, width: 4, height: 4 })) cost += 0.15;
      if (sides.has(item.id) && sides.get(item.id) !== side) cost += 0.25;
      if (cost < least - 1e-9) [best, least] = [side, cost];
    });
    const box = beside(item, best);
    taken.push(box);
    chosen.set(item.id, best);
    centers.set(item.id, box);
  }
  sides.clear();
  for (const [id, side] of chosen) sides.set(id, side);
  return centers;
}
