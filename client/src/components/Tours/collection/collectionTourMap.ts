import type { CollectionTourMapLine } from '@trek/shared';

/**
 * What the collection's map draws of the tours a list keeps (#2937): their
 * lines, and the places they belong to. Each kept tour is a place of the list
 * whose pin stands at its start, so the line is all the map adds.
 */
export interface CollectionTourMapLayer {
  routes: [number, number][][];
  /** The kept tours drawn, by the id of the place each one is. */
  ids: number[];
}

/** The lines to draw, in the order the server answered; a line without a point draws nothing. */
export function tourMapLayer(lines: readonly CollectionTourMapLine[]): CollectionTourMapLayer {
  const drawn = lines.filter((tour) => tour.line.length > 0);
  return {
    routes: drawn.map((tour) => tour.line.map(([lat, lng]): [number, number] => [lat, lng])),
    ids: drawn.map((tour) => tour.id),
  };
}

/** Every point the map has to keep in its frame: the whole of each line, not only its start. */
export function tourMapFramePoints(
  layer: Pick<CollectionTourMapLayer, 'routes'> | null | undefined
): [number, number][] {
  return layer ? layer.routes.flat() : [];
}
