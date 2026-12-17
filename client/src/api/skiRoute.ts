import { skiRouteResponseSchema, type SkiRouteInput, type SkiRouteResponse } from '@trek/shared';
import apiClient from './client';

/** The piste router: a ski tour's legs planned on the piste data the server keeps, held to the contract. */
export const skiRouteApi = {
  plan: (request: SkiRouteInput, signal?: AbortSignal): Promise<SkiRouteResponse> =>
    apiClient.post('/tours/ski/route', request, { signal }).then((r) => skiRouteResponseSchema.parse(r.data)),
};
