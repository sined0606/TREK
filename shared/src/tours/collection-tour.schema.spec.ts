import {
  collectionTourDetailResponseSchema,
  collectionTourListResponseSchema,
  collectionTourMapResponseSchema,
  collectionTourPlanRequestSchema,
  collectionTourSaveRequestSchema,
  collectionTourTakeOverRequestSchema,
  type CollectionTourPlanInput,
  type CollectionTourPlanRequest,
} from './collection-tour.schema';
import type { TourCreateInput, TourCreateRequest } from './tours.schema';

import { describe, expect, expectTypeOf, it } from 'vitest';

/** The least the planner sends for a tour planned in a list: a hike from one point to another. */
const start = { lat: 47, lng: 11, role: 'start', sequence: 0 };
const end = { lat: 47.02, lng: 11.02, role: 'end', sequence: 1 };
const plannedHike = {
  name: 'Ridge walk',
  route_geometry: [
    [47, 11, 600],
    [47.02, 11.02, 650],
  ],
  waypoints: [start, end],
};

const item = {
  id: 4,
  collection_id: 9,
  name: 'Kramerplateauweg',
  description: null,
  tour_type: 'hike',
  distance: 4.8,
  elevation_gain: 533,
  elevation_loss: 530,
  duration: 156,
  planned_duration_minutes: null,
  break_additional_minutes: null,
  max_hiking_difficulty: 1,
  wanderer_ref: null,
  origin: 'trek',
  has_line: true,
  waypoint_count: 3,
  source: { tripTitle: 'Garmisch', tourName: 'Kramer' },
  saved_by: 'maurice',
  saved_at: '2026-10-20 10:00:00',
};

describe('collection tour contracts (LIB-03)', () => {
  it('saves a tour of a trip under its own name or a new one, nothing else', () => {
    expect(collectionTourSaveRequestSchema.parse({ source_trip_id: 2, source_place_id: 7, name: ' Kept ' }).name).toBe(
      'Kept',
    );
    expect(collectionTourSaveRequestSchema.safeParse({ source_trip_id: 2, source_place_id: 7 }).success).toBe(true);
    expect(collectionTourSaveRequestSchema.safeParse({ source_trip_id: 2, source_place_id: 7, name: '' }).success).toBe(
      false,
    );
    expect(collectionTourSaveRequestSchema.safeParse({ source_trip_id: '2', source_place_id: 7 }).success).toBe(false);
    expect(
      collectionTourSaveRequestSchema.safeParse({ source_trip_id: 2, source_place_id: 7, collection_id: 1 }).success,
    ).toBe(false);
  });

  it('plans a tour in the list as a trip tour is planned, a hike without a limit routed at T2', () => {
    expect(collectionTourPlanRequestSchema.parse(plannedHike)).toMatchObject({
      name: 'Ridge walk',
      tour_type: 'hike',
      max_hiking_difficulty: 2,
    });
    const steep = collectionTourPlanRequestSchema.parse({ ...plannedHike, max_hiking_difficulty: 4 });
    expect(steep.max_hiking_difficulty).toBe(4);
    expect(collectionTourPlanRequestSchema.safeParse({ ...plannedHike, max_hiking_difficulty: null }).success).toBe(
      false,
    );
  });

  it('drops the import a trip tour is planned from, so a planner payload that names one still passes', () => {
    const planned = collectionTourPlanRequestSchema.parse({ ...plannedHike, derived_from_place_id: 12 });
    expect(planned).not.toHaveProperty('derived_from_place_id');
    expect(collectionTourPlanRequestSchema.parse({ ...plannedHike, expected_revision: 3 }).expected_revision).toBe(3);
  });

  it('keeps what a ski tour was planned on: its options, the piste data build and the legs the router planned', () => {
    const ski = collectionTourPlanRequestSchema.parse({
      ...plannedHike,
      tour_type: 'ski',
      ski_discipline: 'alpine',
      ski_options: { max_difficulty: 'advanced' },
      ski_route_build: '2026-11-02',
      ski_planned_legs: [0],
    });
    expect(ski).toMatchObject({ ski_route_build: '2026-11-02', ski_planned_legs: [0], max_hiking_difficulty: null });
    expect(ski.ski_options?.max_difficulty).toBe('advanced');
  });

  it('refuses what a trip tour write refuses: one point, points out of order, a run without its profile', () => {
    expect(collectionTourPlanRequestSchema.safeParse({ ...plannedHike, waypoints: [start] }).success).toBe(false);
    expect(() =>
      collectionTourPlanRequestSchema.parse({ ...plannedHike, waypoints: [start, { ...end, role: 'via' }] }),
    ).toThrow(/Waypoint 1 must be end with sequence 1/);
    expect(() =>
      collectionTourPlanRequestSchema.parse({ ...plannedHike, waypoints: [start, { ...end, sequence: 4 }] }),
    ).toThrow(/Waypoint 1 must be end with sequence 1/);
    expect(() => collectionTourPlanRequestSchema.parse({ ...plannedHike, tour_type: 'run' })).toThrow(
      /a run needs a run profile/,
    );
  });

  it('types a tour planned in a list as a trip tour create without the import it came from', () => {
    expectTypeOf<CollectionTourPlanRequest>().toEqualTypeOf<Omit<TourCreateRequest, 'derived_from_place_id'>>();
    expectTypeOf<CollectionTourPlanInput>().toEqualTypeOf<Omit<TourCreateInput, 'derived_from_place_id'>>();
  });

  it('takes a kept tour into a trip only once the choice about its points is said', () => {
    const accepts = (body: unknown) => collectionTourTakeOverRequestSchema.safeParse(body).success;
    const body = { collection_id: 9, collection_tour_id: 4, include_waypoints: false };
    expect(collectionTourTakeOverRequestSchema.parse(body)).toEqual(body);
    expect(accepts({ collection_id: 9, collection_tour_id: 4 })).toBe(false);
    expect(accepts({ collection_tour_id: 4, include_waypoints: true })).toBe(false);
    expect(accepts({ ...body, include_waypoints: 'yes' })).toBe(false);
    expect(accepts({ ...body, day_id: 1 })).toBe(false);
  });

  it('lists kept tours with where they came from, unknown measures staying unknown', () => {
    const answer = collectionTourListResponseSchema.parse({
      tours: [item, { ...item, id: 5, distance: null, saved_by: null }],
    });
    expect(answer.tours[1]?.distance).toBeNull();
    expect(answer.tours[1]?.saved_by).toBeNull();
    expect(collectionTourListResponseSchema.parse({ tours: [{ ...item, source: null }] }).tours[0]?.source).toBeNull();
    expect(collectionTourListResponseSchema.safeParse({ tours: [{ ...item, source: undefined }] }).success).toBe(false);
    expect(collectionTourListResponseSchema.safeParse({ tours: [{ ...item, origin: 'komoot' }] }).success).toBe(false);
  });

  it('previews the line, the points in order and the trips it could go into', () => {
    const detail = collectionTourDetailResponseSchema.parse({
      tour: item,
      line: [[47.4, 11.1]],
      points: [
        { role: 'start', name: null, shaping: false },
        { role: 'end', name: 'Hut', shaping: false },
      ],
      trips: [{ id: 3, title: 'Alps', start_date: null, end_date: null, can_add: true }],
    });
    expect(detail.points[1]?.name).toBe('Hut');
    expect(
      collectionTourDetailResponseSchema.safeParse({
        ...detail,
        points: [{ role: 'middle', name: null, shaping: false }],
      }).success,
    ).toBe(false);
  });

  it('draws every kept tour on the map by its line, its type and the name its start pin shows', () => {
    const map = collectionTourMapResponseSchema.parse({
      tours: [
        {
          id: 4,
          name: 'Kramerplateauweg',
          tour_type: 'hike',
          line: [
            [47.4, 11.1],
            [47.41, 11.12],
          ],
        },
      ],
    });
    expect(map.tours[0]?.line).toHaveLength(2);
    expect(collectionTourMapResponseSchema.parse({ tours: [] }).tours).toEqual([]);
    expect(
      collectionTourMapResponseSchema.safeParse({ tours: [{ id: 4, name: 'x', tour_type: 'sail', line: [] }] }).success,
    ).toBe(false);
    expect(
      collectionTourMapResponseSchema.safeParse({ tours: [{ id: 4, name: 'x', tour_type: 'hike', line: [[47.4]] }] })
        .success,
    ).toBe(false);
  });
});
