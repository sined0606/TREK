import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useTourMapLines } from './useTourMapLines';

type Planner = Parameters<typeof useTourMapLines>[0];
type Line = [number, number][];

const A: Line = [
  [1, 1],
  [2, 2],
];
const B: Line = [
  [3, 3],
  [4, 4],
];
const C: Line = [
  [5, 5],
  [6, 6],
];

function planner(overrides: Record<string, unknown> = {}): Planner {
  return {
    mode: { type: 'neutral' },
    readOnlyGpxAnalysis: null,
    route: null,
    routeParts: null,
    routeCurrent: true,
    error: null,
    isPaddle: false,
    legVariants: { comparison: null, focus: null },
    roundHikes: { view: null, focus: null, frame: null },
    ...overrides,
  } as unknown as Planner;
}

const closed = { open: false, line: null };
const noPreview = { line: null };

function lines(
  tourPlanner: Planner,
  wanderer: { open: boolean; line: Line | null } = closed,
  conversion: { line: Line | null } = noPreview
) {
  return renderHook(() => useTourMapLines(tourPlanner, wanderer, conversion)).result.current;
}

describe('useTourMapLines', () => {
  it('draws no line while the planner is neutral', () => {
    const { drawn, offered } = lines(planner());
    expect(drawn.route).toBeNull();
    expect(drawn.overlays).toEqual([]);
    expect(offered.ways).toBeNull();
  });

  it('draws the routed and hand-drawn parts of a draft as separate lines', () => {
    const parts = [
      { coordinates: A, free: false },
      { coordinates: B, free: true },
    ];
    for (const type of ['new-draft', 'edit-saved']) {
      const { drawn } = lines(planner({ mode: { type, placeId: 1 }, routeParts: parts, route: [...A, ...B] }));
      expect(drawn.route).toEqual([A, B]);
      expect(drawn.walking).toEqual([false, true]);
    }
  });

  it('draws the draft as one line when it has no parts', () => {
    const { drawn } = lines(planner({ mode: { type: 'new-draft' }, route: A }));
    expect(drawn.route).toEqual([A]);
  });

  it('draws the wanderer preview while the browser is open, and nothing when it has no line', () => {
    const draft = planner({ mode: { type: 'new-draft' }, route: A });
    expect(lines(draft, { open: true, line: C }).drawn.route).toEqual([C]);
    expect(lines(draft, { open: true, line: null }).drawn.route).toBeNull();
  });

  it('draws a viewed import and the converted suggestion side by side', () => {
    const viewing = planner({
      mode: { type: 'view-gpx', placeId: 1, tour: { tour_type: 'hike' } },
      readOnlyGpxAnalysis: { routeCoordinates: A },
    });
    expect(lines(viewing).drawn.route).toEqual([A]);
    const { drawn } = lines(viewing, closed, { line: B });
    expect(drawn.route).toEqual([A, B]);
    expect(drawn.walking).toEqual([true, false]);
  });

  it('lays the ways on offer over the route being edited', () => {
    const variants = [{ key: 'a', coordinates: B }];
    const editing = planner({
      mode: { type: 'edit-saved', placeId: 1 },
      route: A,
      legVariants: { comparison: { variants }, focus: 'a' },
    });
    const { drawn, offered } = lines(editing);
    expect(offered.ways).toEqual(variants);
    expect(drawn.overlays?.length).toBe(1);
    expect(lines(editing, { open: true, line: null }).offered.ways).toBeNull();
  });
});
