import type { CollectionPlace } from '@trek/shared';
import { placesPath } from '../../utils/placesRoutes';

/** Where a list's tour is planned: a new one, or the kept tour `tourId` edited. */
export function collectionTourEditorPath(listId: number, tourId?: number): string {
  return `${placesPath(listId)}/tours/${tourId === undefined ? 'new' : `${tourId}/edit`}`;
}

/** The route's ids as numbers: the list, and the tour to edit (null for a new one, NaN for one that is no id). */
export function editorRouteIds(params: { id?: string; tourId?: string }): { listId: number; tourId: number | null } {
  return {
    listId: Number(params.id),
    tourId: params.tourId === undefined ? null : Number(params.tourId),
  };
}

/** Whether a role on a list lets the user change what it keeps. */
export function canEditList(role: string | null): boolean {
  return role === 'owner' || role === 'admin' || role === 'editor';
}

/**
 * What the editor's map frames: the tour's points once it has any, else the
 * list's places that have a spot, so a new tour starts where the list lies.
 */
export function editorFocusPoints(
  waypoints: readonly { lat: number; lng: number }[],
  places: readonly Pick<CollectionPlace, 'lat' | 'lng'>[]
): [number, number][] {
  if (waypoints.length > 0) return waypoints.map((point) => [point.lat, point.lng]);
  return places.flatMap<[number, number]>((place) =>
    place.lat != null && place.lng != null && Number.isFinite(place.lat) && Number.isFinite(place.lng)
      ? [[place.lat, place.lng]]
      : []
  );
}
