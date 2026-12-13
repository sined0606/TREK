import type { CollectionTourMapLine, TourTypeKey } from '@trek/shared';

/** A kept tour's start as the collection's map pins it; the id names the tour it opens. */
interface TourStartPin {
  id: string;
  lat: number;
  lng: number;
  name: string;
  detail?: string;
  label: string;
}

/** What the collection's map draws of the tours a list keeps (#2937), and what a click on a start pin opens. */
export interface CollectionTourMapLayer {
  routes: [number, number][][];
  starts: TourStartPin[];
  onOpenStart: (pinId: string) => void;
}

/** The mark inside a start pin: the way the tour sets off, the same in every language. */
const START_MARK = '▶';

const PIN_PREFIX = 'tour:';

/** The pin id of a kept tour's start. */
export function tourStartPinId(tourId: number): string {
  return `${PIN_PREFIX}${tourId}`;
}

/** The kept tour a start pin stands for; null for a pin that is no tour's start. */
export function tourIdOfStartPin(pinId: string): number | null {
  if (!pinId.startsWith(PIN_PREFIX)) return null;
  const id = Number(pinId.slice(PIN_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * The lines to draw and a pin at each one's first point, in the order the
 * server answered; a line without a point draws nothing and gets no pin.
 */
export function tourMapShapes(
  lines: readonly CollectionTourMapLine[],
  typeName: (type: TourTypeKey) => string
): Pick<CollectionTourMapLayer, 'routes' | 'starts'> {
  const drawn = lines.filter((tour) => tour.line.length > 0);
  return {
    routes: drawn.map((tour) => tour.line.map(([lat, lng]): [number, number] => [lat, lng])),
    starts: drawn.map((tour) => {
      const [lat, lng] = tour.line[0] as [number, number];
      return {
        id: tourStartPinId(tour.id),
        lat,
        lng,
        name: tour.name,
        detail: typeName(tour.tour_type),
        label: START_MARK,
      };
    }),
  };
}

/** Every point the map has to keep in its frame: the whole of each line, not only its start. */
export function tourMapFramePoints(
  layer: Pick<CollectionTourMapLayer, 'routes'> | null | undefined
): [number, number][] {
  return layer ? layer.routes.flat() : [];
}
