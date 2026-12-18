import type {
  Collection,
  CollectionTourDetailResponse,
  CollectionTourListResponse,
  CollectionTourMapResponse,
  CollectionTourPlanInput,
  CollectionTourSaveRequest,
  CollectionTourSaveResponse,
  CollectionTourTakeOverRequest,
  TourCreateResponse,
  TourDetailResponse,
} from '@trek/shared';
import { collectionsApi } from '../api/collections';
import { collectionToursApi } from '../api/collectionTours';
import { cacheTourAnswer } from '../db/cacheTour';
import { requireOnline } from './onlineOnly';

/**
 * LIB-03, online only on purpose, like the collections themselves: a kept
 * tour lives apart from every trip, so there is no trip cache it belongs to,
 * and who may read, keep or take one is decided by the server at the moment
 * it is asked. A tour taken into a trip goes into that trip's cache once it
 * exists, as the take-over from another trip does.
 */
export const collectionToursRepo = {
  /** The user's collections, to choose the one a tour is kept in. */
  async lists(): Promise<Collection[]> {
    requireOnline();
    return (await collectionsApi.list()).collections;
  },

  async list(collectionId: number, signal?: AbortSignal): Promise<CollectionTourListResponse> {
    requireOnline();
    return await collectionToursApi.list(collectionId, signal);
  },

  /** #2937: the kept tours' lines for the collection's map. */
  async mapLines(collectionId: number, signal?: AbortSignal): Promise<CollectionTourMapResponse> {
    requireOnline();
    return await collectionToursApi.map(collectionId, signal);
  },

  async detail(collectionId: number, tourId: number, signal?: AbortSignal): Promise<CollectionTourDetailResponse> {
    requireOnline();
    return await collectionToursApi.detail(collectionId, tourId, signal);
  },

  async save(collectionId: number, body: CollectionTourSaveRequest): Promise<CollectionTourSaveResponse> {
    requireOnline();
    return await collectionToursApi.save(collectionId, body);
  },

  /** A tour planned in the list itself, with no trip to come from. */
  async plan(collectionId: number, payload: CollectionTourPlanInput): Promise<TourCreateResponse> {
    requireOnline();
    return await collectionToursApi.plan(collectionId, payload);
  },

  /** A kept tour as the planner opens it for editing. */
  async planDetail(collectionId: number, tourId: number, signal?: AbortSignal): Promise<TourDetailResponse> {
    requireOnline();
    return await collectionToursApi.planDetail(collectionId, tourId, signal);
  },

  /** The planner's changes over a kept tour, naming the revision they were made at. */
  async update(collectionId: number, tourId: number, payload: CollectionTourPlanInput): Promise<TourDetailResponse> {
    requireOnline();
    return await collectionToursApi.update(collectionId, tourId, payload);
  },

  async takeOver(tripId: number, body: CollectionTourTakeOverRequest): Promise<TourCreateResponse> {
    requireOnline();
    const result = await collectionToursApi.takeOver(tripId, body);
    await cacheTourAnswer(tripId, result);
    return result;
  },
};
