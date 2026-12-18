import type {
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
import apiClient from './client';

const base = (collectionId: number) => `/addons/collections/${collectionId}/tours`;

/** LIB-03: the whole tours a collection keeps, keeping one and taking one into a trip. */
export const collectionToursApi = {
  list: (collectionId: number, signal?: AbortSignal): Promise<CollectionTourListResponse> =>
    apiClient.get(base(collectionId), { signal }).then((r) => r.data),
  /** #2937: every kept tour's line, thinned for drawing them all on the collection's map. */
  map: (collectionId: number, signal?: AbortSignal): Promise<CollectionTourMapResponse> =>
    apiClient.get(`${base(collectionId)}/map`, { signal }).then((r) => r.data),
  detail: (collectionId: number, tourId: number, signal?: AbortSignal): Promise<CollectionTourDetailResponse> =>
    apiClient.get(`${base(collectionId)}/${tourId}`, { signal }).then((r) => r.data),
  save: (collectionId: number, body: CollectionTourSaveRequest): Promise<CollectionTourSaveResponse> =>
    apiClient.post(base(collectionId), body).then((r) => r.data),
  /** A tour planned in the list itself, kept like a tour saved from a trip; answered as the planner reads a saved tour. */
  plan: (collectionId: number, body: CollectionTourPlanInput): Promise<TourCreateResponse> =>
    apiClient.post(`${base(collectionId)}/planned`, body).then((r) => r.data),
  /** A kept tour as the planner opens it for editing, with the revision a save names. */
  planDetail: (collectionId: number, tourId: number, signal?: AbortSignal): Promise<TourDetailResponse> =>
    apiClient.get(`${base(collectionId)}/${tourId}/plan`, { signal }).then((r) => r.data),
  /** Saves the planner's changes over a kept tour; a stale `expected_revision` is refused with a 409. */
  update: (collectionId: number, tourId: number, body: CollectionTourPlanInput): Promise<TourDetailResponse> =>
    apiClient.put(`${base(collectionId)}/${tourId}`, body).then((r) => r.data),
  takeOver: (tripId: number, body: CollectionTourTakeOverRequest): Promise<TourCreateResponse> =>
    apiClient.post(`/trips/${tripId}/tours/from-collection`, body).then((r) => r.data),
};
