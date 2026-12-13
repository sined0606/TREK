/**
 * #2937: a place of a list can be a kept tour, a place with a tour facet, as a
 * tour in a trip is. Copying such a place into a trip makes a tour of it there,
 * with its line, every measure and setting and all its points, and saving a
 * tour of a trip into a list keeps it whole; only the tours module knows how
 * to read and write a tour. Declared here and provided by the tours
 * module, which already depends on this one: the collections service looks it
 * up at call time instead of importing it, so the two modules do not import
 * each other. Where nothing provides it (a suite that boots only this module,
 * or the Tours addon's module left out), a kept tour is copied as the place it
 * also is.
 */
export const KEPT_TOUR_COPY = Symbol('KEPT_TOUR_COPY');

export interface KeptTourCopyPort {
  /**
   * Makes a tour of the trip from the kept tour that is the place
   * `collectionPlaceId` of the list `collectionId`, under `name`, with all its
   * points, inside the caller's transaction; answers the new trip place's id,
   * or null when the trip has Tours off, where it goes in as the place it also
   * is. Refuses when the kept tour is gone or has nothing to start from.
   */
  copyIntoTrip(tripId: number, collectionId: number, collectionPlaceId: number, name: string): Promise<number | null>;

  /**
   * Keeps the tour of a trip that is the place `placeId` in the list, as a
   * place of it with the whole tour, inside the caller's transaction, placed
   * after the list's places; answers the new place's id, or null when that
   * place is no tour (or the trip has Tours off) and is saved as a place.
   */
  keepFromTrip(keep: KeepFromTrip): Promise<number | null>;
}

/** A tour of a trip to keep in a list, and who keeps it. */
export interface KeepFromTrip {
  tripId: number;
  placeId: number;
  collectionId: number;
  userId: number;
}
