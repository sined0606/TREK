import type { TourCreateRequest, TourCreateResponse, TourDetailResponse, TourListItem } from '@trek/shared';
import { tourRepo } from '../../../repo/tourRepo';

/**
 * Where a planner without a trip keeps its tours: a saved-places list. It
 * creates, updates and reads a tour by the place id the planner knows it by,
 * taking the payload a trip's planner sends.
 */
export interface TourPlannerList {
  create(payload: TourCreateRequest): Promise<TourCreateResponse>;
  update(placeId: number, payload: TourCreateRequest): Promise<TourDetailResponse>;
  detail(placeId: number, signal: AbortSignal): Promise<TourDetailResponse>;
}

/** A planner belongs to a trip or to a list, never to neither. */
export type TourPlannerOwner = { tripId: number | string; list?: undefined } | { tripId: null; list: TourPlannerList };

/** What the planner saves and opens a tour through, whoever it belongs to. */
export interface TourPlannerSource {
  create(payload: TourCreateRequest): Promise<TourCreateResponse>;
  update(placeId: number, payload: TourCreateRequest): Promise<TourDetailResponse>;
  detail(placeId: number, signal: AbortSignal): Promise<TourDetailResponse>;
  /** SKI-02: the line a ski tour was saved with, as this device keeps it per trip; a list keeps none. */
  savedSkiLine(tour: TourListItem): Promise<string | null>;
}

const noSavedLine = async (): Promise<string | null> => null;
const noOwner = (): Promise<never> => Promise.reject(new Error('A tour planner needs a trip or a list'));

/** The trip's repository for a trip's planner, the list for a list's; one with neither refuses every call. */
export function tourPlannerSourceOf(
  tripId: number | string | null,
  list: TourPlannerList | undefined
): TourPlannerSource {
  if (list) {
    return {
      create: (payload) => list.create(payload),
      update: (placeId, payload) => list.update(placeId, payload),
      detail: (placeId, signal) => list.detail(placeId, signal),
      savedSkiLine: noSavedLine,
    };
  }
  if (tripId === null) return { create: noOwner, update: noOwner, detail: noOwner, savedSkiLine: noSavedLine };
  return {
    create: (payload) => tourRepo.create(tripId, payload),
    update: (placeId, payload) => tourRepo.update(tripId, placeId, payload),
    detail: (placeId, signal) => tourRepo.detail(tripId, placeId, signal),
    savedSkiLine: async (tour) => (tour.tour_type === 'ski' ? await tourRepo.savedLine(tripId, tour.place_id) : null),
  };
}
