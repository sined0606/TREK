import type { KeptToursBridge } from '../../src/nest/collections/kept-tours-bridge.service';
import type { PlaceChangesService } from '../../src/nest/place-changes/place-changes.service';

/**
 * A PlaceChangesService for the suites that build a places or collections
 * service by hand and are about something else: it runs every write and
 * records no history. The history itself is tested in
 * tests/unit/nest/place-changes/ and tests/e2e/place-history.e2e.test.ts.
 */
export function passThroughPlaceChanges(): PlaceChangesService {
  return {
    track: <T>(_targets: unknown, _editor: unknown, write: () => Promise<T>) => write(),
  } as unknown as PlaceChangesService;
}

/**
 * A KeptToursBridge with no tours module behind it, for the same suites: a
 * trip's place is saved, and a saved place copied, as the place it is. Kept
 * tours are tested in tests/e2e/collection-tours.e2e.test.ts.
 */
export function passThroughKeptTours(): KeptToursBridge {
  return {
    keepFromTrip: async () => null,
    keepOrSave: async (_keep: unknown, asPlace: () => Promise<number>) => asPlace(),
    intoTrip: async (_tripId: number, _saved: unknown, asPlace: () => Promise<number>) => ({
      id: await asPlace(),
      tour: false,
    }),
  } as unknown as KeptToursBridge;
}
