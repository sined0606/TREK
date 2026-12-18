/**
 * Whole tours kept in a collection (LIB-03), through the real JwtAuthGuard,
 * AddonGuard and TripAccessGuard against a migrated and seeded temp SQLite db,
 * every answer checked against its response contract. The permission check is
 * a container spy and the broadcasts go to a FakeRealtimeService.
 *
 * Fixtures: user 1 owns trips 5 and 6 and the collection, user 2 is a member
 * of trip 5 whom the spy denies 'place_edit' and a viewer of the collection,
 * user 3 has no access to either.
 */
import { CollectionPlaces } from '../../src/db/entities/CollectionPlaces.entity';
import { CollectionTours } from '../../src/db/entities/CollectionTours.entity';
import { DayAssignments } from '../../src/db/entities/DayAssignments.entity';
import { Places } from '../../src/db/entities/Places.entity';
import { TourTypes } from '../../src/db/entities/TourTypes.entity';
import { TourWaypoints } from '../../src/db/entities/TourWaypoints.entity';
import { Trips } from '../../src/db/entities/Trips.entity';
import { TrekExceptionFilter } from '../../src/nest/common/trek-exception.filter';
import { ZodValidationPipe } from '../../src/nest/common/zod-validation.pipe';
import { JourneyDomainService } from '../../src/nest/journey/journey-domain.service';
import { PermissionsService } from '../../src/nest/permissions/permissions.service';
import { RealtimeModule } from '../../src/nest/realtime/realtime.module';
import { RealtimeService } from '../../src/nest/realtime/realtime.service';
import { ToursModule } from '../../src/nest/tours/tours.module';
import { createSnapshotTestDb } from '../helpers/db-mock';
import { addCollectionMember, makeCollection } from '../helpers/factories/collections';
import { countRows, deleteRows, findRow, insertRows, updateRows } from '../helpers/factories/rows';
import { setAddonEnabled } from '../helpers/factories/settings';
import { addTripMember } from '../helpers/factories/trips';
import { makeUser } from '../helpers/factories/users';
import { FakeRealtimeService } from '../helpers/fake-realtime';
import { createTestMikroOrmModule, createTestOrm, type TestOrm } from '../helpers/test-orm';
import { TestUnitOfWorkModule } from '../helpers/test-uow';
import { sessionCookie } from './harness';
import { Test } from '@nestjs/testing';

import cookieParser from 'cookie-parser';
import type { Server } from 'http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

vi.mock('../../src/nest/audit/audit-log.logger', () => ({
  LOG_LEVEL: 'error',
  logInfo: vi.fn(),
  logDebug: vi.fn(),
  logError: vi.fn(),
  logWarn: vi.fn(),
}));

const { journeyHooks } = vi.hoisted(() => ({
  journeyHooks: {
    reconcileTripSkeletons: vi.fn().mockResolvedValue(undefined),
    onPlaceCreated: vi.fn().mockResolvedValue(undefined),
    onPlaceUpdated: vi.fn().mockResolvedValue(undefined),
    onPlaceDeleted: vi.fn().mockResolvedValue(undefined),
  },
}));

const db = createSnapshotTestDb();
const realtime = new FakeRealtimeService();

let orm: TestOrm;
let checkPermission: MockInstance;
let collectionId: number;

const OWNER = 1;
const MEMBER = 2;
const OUTSIDER = 3;

const GEOMETRY = [
  [47, 11, 600],
  [47.01, 11.01, 700],
  [47.02, 11.02, 650],
];
const tourBody = (overrides: Record<string, unknown> = {}) => ({
  name: 'Ridge walk',
  route_geometry: GEOMETRY,
  waypoints: [
    { lat: 47, lng: 11, role: 'start', sequence: 0 },
    { lat: 47.01, lng: 11.01, role: 'via', sequence: 1, name: 'Saddle' },
    { lat: 47.02, lng: 11.02, role: 'end', sequence: 2 },
  ],
  max_hiking_difficulty: 3,
  duration_seconds: 3600,
  ...overrides,
});

describe('Collection tours e2e (real guards + temp SQLite)', () => {
  let server: Server;
  let app: Awaited<ReturnType<typeof build>>;

  async function build() {
    const moduleRef = await Test.createTestingModule({
      imports: [
        await TestUnitOfWorkModule.forRoot(db),
        await createTestMikroOrmModule(db),
        RealtimeModule,
        ToursModule,
      ],
    })
      .overrideProvider(RealtimeService)
      .useValue(realtime)
      .overrideProvider(JourneyDomainService)
      .useValue(journeyHooks)
      .compile();
    const nest = moduleRef.createNestApplication();
    nest.use(cookieParser());
    nest.useGlobalPipes(new ZodValidationPipe());
    nest.useGlobalFilters(new TrekExceptionFilter());
    await nest.init();
    return nest;
  }

  const as = (userId: number) => ({ Cookie: sessionCookie(userId) });

  const createTour = async (tripId = 5, body: Record<string, unknown> = tourBody()) => {
    const res = await request(server).post(`/api/trips/${tripId}/tours`).set(as(OWNER)).send(body);
    expect(res.status).toBe(201);
    return res.body.tour.place_id as number;
  };

  const keep = async (placeId: number, userId = OWNER, extra: Record<string, unknown> = {}) =>
    request(server)
      .post(`/api/addons/collections/${collectionId}/tours`)
      .set(as(userId))
      .send({ source_trip_id: 5, source_place_id: placeId, ...extra });

  /** The planner's payload posted to the list itself, from the socket named when there is one. */
  const plan = async (userId = OWNER, body: Record<string, unknown> = tourBody(), socketId?: string) =>
    request(server)
      .post(`/api/addons/collections/${collectionId}/tours/planned`)
      .set({ ...as(userId), ...(socketId ? { 'X-Socket-Id': socketId } : {}) })
      .send(body);

  beforeAll(async () => {
    orm = await createTestOrm(db);
    // Pinned ids: the session cookies sign for exactly these users.
    await makeUser(orm, { id: 1, username: 'owner', email: 'owner@example.test', role: 'user', password_version: 0 });
    await makeUser(orm, { id: 2, username: 'member', email: 'member@example.test', role: 'user', password_version: 0 });
    await makeUser(orm, {
      id: 3,
      username: 'outsider',
      email: 'outsider@example.test',
      role: 'user',
      password_version: 0,
    });
    await insertRows(orm, Trips, [
      { id: 5, user: 1, title: 'Alps' },
      { id: 6, user: 1, title: 'Other' },
    ]);
    await addTripMember(orm, 5, 2);
    const list = await makeCollection(orm, OWNER, { name: 'Hikes' });
    collectionId = list.id;
    await addCollectionMember(orm, collectionId, MEMBER, { role: 'viewer' });
    app = await build();
    checkPermission = vi.spyOn(app.get(PermissionsService), 'checkPermission');
    server = app.getHttpServer();
  });

  beforeEach(async () => {
    checkPermission.mockImplementation(
      async (action: string, _role: string, _owner: number, userId: number) =>
        !(action === 'place_edit' && userId === MEMBER),
    );
    await setAddonEnabled(orm, 'tours', true);
    await setAddonEnabled(orm, 'collections', true);
    realtime.broadcastMock.mockClear();
    realtime.broadcastToUserMock.mockClear();
    await deleteRows(orm, CollectionTours);
    await deleteRows(orm, CollectionPlaces);
    await deleteRows(orm, DayAssignments);
    await deleteRows(orm, Places);
  });

  afterAll(async () => {
    await app.close();
    await orm.close();
  });

  it('keeps a tour, lists it for every member and shows what taking it over asks about', async () => {
    const source = await createTour();
    const kept = await keep(source, OWNER, { name: 'Ridge, kept' });
    expect(kept.status).toBe(201);
    expect(kept.body.tour).toMatchObject({
      name: 'Ridge, kept',
      tour_type: 'hike',
      has_line: true,
      waypoint_count: 3,
      source: { tripTitle: 'Alps', tourName: 'Ridge walk' },
      saved_by: 'owner',
    });
    expect(realtime.broadcastToUserMock).toHaveBeenCalledWith(
      MEMBER,
      { type: 'collections:updated', collectionId },
      undefined,
    );

    const listed = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(MEMBER));
    expect(listed.status).toBe(200);
    expect(listed.body.tours.map((tour: { id: number }) => tour.id)).toEqual([kept.body.tour.id]);

    const detail = await request(server)
      .get(`/api/addons/collections/${collectionId}/tours/${kept.body.tour.id}`)
      .set(as(MEMBER));
    expect(detail.status).toBe(200);
    expect(detail.body.line).toEqual(GEOMETRY.map(([lat, lng]) => [lat, lng]));
    expect(detail.body.points).toEqual([
      { role: 'start', name: null, shaping: false },
      { role: 'via', name: 'Saddle', shaping: false },
      { role: 'end', name: null, shaping: false },
    ]);
    // The member sees the trip they belong to, without the right to add a tour to it.
    expect(detail.body.trips).toEqual([{ id: 5, title: 'Alps', start_date: null, end_date: null, can_add: false }]);
  });

  it('draws the line of every kept tour on the collection map for every member, and only for them (#2937)', async () => {
    const source = await createTour();
    const kept = (await keep(source, OWNER, { name: 'Ridge, kept' })).body.tour as { id: number };
    const path = `/api/addons/collections/${collectionId}/tours/map`;

    const map = await request(server).get(path).set(as(MEMBER));
    expect(map.status).toBe(200);
    expect(map.body).toEqual({
      tours: [{ id: kept.id, name: 'Ridge, kept', tour_type: 'hike', line: GEOMETRY.map(([lat, lng]) => [lat, lng]) }],
    });

    const stranger = await request(server).get(path).set(as(OUTSIDER));
    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'Collection not found' });
    expect((await request(server).get(path)).status).toBe(401);
  });

  it('takes a kept tour into a trip with its points, or with its line only, and changes neither source', async () => {
    const source = await createTour();
    const kept = (await keep(source)).body.tour as { id: number };
    // A later change to the source does not reach the kept tour.
    await request(server)
      .put(`/api/trips/5/tours/${source}`)
      .set(as(OWNER))
      .send(tourBody({ name: 'Changed later' }));
    // Making the source and changing it told trip 5; from here on only the trip it is taken into hears of it.
    realtime.broadcastMock.mockClear();

    const full = await request(server)
      .post('/api/trips/6/tours/from-collection')
      .set(as(OWNER))
      .send({ collection_id: collectionId, collection_tour_id: kept.id, include_waypoints: true });
    expect(full.status).toBe(201);
    expect(full.body.tour).toMatchObject({ name: 'Ridge walk', planned: false, revision: 1 });
    const roles = full.body.waypoints.map((point: { role: string; name?: string }) => [point.role, point.name ?? null]);
    expect(roles).toEqual([
      ['start', null],
      ['via', 'Saddle'],
      ['end', null],
    ]);
    expect(full.body.provenance.takenOverFrom).toEqual({ tripTitle: 'Alps', tourName: 'Ridge walk' });
    expect(realtime.broadcastMock.mock.calls.every(([tripId]) => String(tripId) === '6')).toBe(true);

    const bare = await request(server)
      .post('/api/trips/6/tours/from-collection')
      .set(as(OWNER))
      .send({ collection_id: collectionId, collection_tour_id: kept.id, include_waypoints: false, name: 'Bare' });
    expect(bare.status).toBe(201);
    expect(bare.body.tour).toMatchObject({ name: 'Bare', has_waypoints: false });
    expect(await countRows(orm, TourWaypoints, { place: bare.body.tour.place_id })).toBe(0);
    expect((await findRow(orm, Places, { id: bare.body.tour.place_id }))?.route_geometry).toBe(
      JSON.stringify(GEOMETRY),
    );
    expect(await countRows(orm, Places, { trip: 6 })).toBe(2);
    expect(await countRows(orm, DayAssignments)).toBe(0);
    expect(await countRows(orm, CollectionTours)).toBe(1);
    expect((await findRow(orm, Places, { id: source }))?.name).toBe('Changed later');
  });

  it('refuses a viewer keeping, a stranger reading, a trip without place_edit and an unsaid choice about the points', async () => {
    const source = await createTour();
    expect((await keep(source, MEMBER)).status).toBe(403);
    const kept = (await keep(source)).body.tour as { id: number };
    const stranger = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(OUTSIDER));
    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'Collection not found' });

    const body = { collection_id: collectionId, collection_tour_id: kept.id, include_waypoints: true };
    const takeOver = (tripId: number, userId: number) =>
      request(server).post(`/api/trips/${tripId}/tours/from-collection`).set(as(userId)).send(body);
    expect((await takeOver(5, MEMBER)).status).toBe(403);
    expect((await takeOver(6, OUTSIDER)).status).toBe(404);
    const unsaid = await request(server)
      .post('/api/trips/6/tours/from-collection')
      .set(as(OWNER))
      .send({ collection_id: collectionId, collection_tour_id: kept.id });
    expect(unsaid.status).toBe(400);
    const wrongList = await request(server)
      .post('/api/trips/6/tours/from-collection')
      .set(as(OWNER))
      .send({ ...body, collection_id: collectionId + 1000 });
    expect(wrongList.status).toBe(404);
    expect(await countRows(orm, Places, { trip: 6 })).toBe(0);
  });

  it('#2937: a kept tour is a place of its list, goes into a trip as a tour with its points, and a saved trip tour keeps its line', async () => {
    const source = await createTour();
    const kept = (await keep(source)).body.tour as { id: number };
    await request(server)
      .post('/api/addons/collections/places')
      .set(as(OWNER))
      .send({ collection_id: collectionId, name: 'Hut', lat: 46, lng: 10 });

    const list = await request(server).get(`/api/addons/collections/${collectionId}`).set(as(MEMBER));
    expect(list.status).toBe(200);
    expect(list.body.collection.place_count).toBe(2);
    const places = list.body.places as Array<{ id: number; name: string; tour_place_id?: number | null; lat: number }>;
    expect(places.find((place) => place.id === kept.id)).toMatchObject({ tour_place_id: kept.id, lat: 47, lng: 11 });
    expect(places.find((place) => place.name === 'Hut')?.tour_place_id).toBeNull();

    realtime.broadcastMock.mockClear();
    const copied = await request(server)
      .post('/api/addons/collections/copy-to-trip')
      .set(as(OWNER))
      .send({ trip_id: 6, place_ids: [kept.id] });
    expect(copied.status).toBe(200);
    expect(copied.body.copied).toBe(1);
    const madeId = copied.body.created[0].id as number;
    expect(await findRow(orm, Places, { id: madeId })).toMatchObject({ name: 'Ridge walk', lat: 47, lng: 11 });
    expect(await countRows(orm, TourWaypoints, { place: madeId })).toBe(3);
    expect(realtime.broadcastMock).toHaveBeenCalledWith(6, 'tours:changed', { placeIds: [madeId] }, undefined);

    const saved = await request(server)
      .post('/api/addons/collections/places/from-trip')
      .set(as(OWNER))
      .send({ collection_id: collectionId, source_trip_id: 5, source_place_id: source, force: true });
    expect(saved.status).toBe(200);
    expect(saved.body.place).toMatchObject({ name: 'Ridge walk', lat: 47, lng: 11 });
    expect(saved.body.place.tour_place_id).toBe(saved.body.place.id);
    const tours = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(OWNER));
    expect(tours.body.tours).toHaveLength(2);
    expect(tours.body.tours.every((tour: { has_line: boolean }) => tour.has_line)).toBe(true);
  });

  it('plans a tour in the list itself: kept like a saved tour, answered as the planner reads one, told to every member', async () => {
    const planned = await plan(OWNER, tourBody(), 'sock-planner');
    expect(planned.status).toBe(201);
    const id = planned.body.tour.place_id as number;
    expect(planned.body.tour).toMatchObject({
      name: 'Ridge walk',
      tour_type: 'hike',
      origin: 'trek',
      max_hiking_difficulty: 3,
      duration: 60,
      derived_from_place_id: null,
      planned: false,
      has_waypoints: true,
      revision: 1,
    });
    const points = planned.body.waypoints as Array<{ role: string; name?: string | null; key?: string }>;
    expect(points.map((point) => [point.role, point.name ?? null])).toEqual([
      ['start', null],
      ['via', 'Saddle'],
      ['end', null],
    ]);
    expect(points.every((point) => typeof point.key === 'string' && point.key.length > 0)).toBe(true);
    const told = { type: 'collections:updated', collectionId };
    expect(realtime.broadcastToUserMock).toHaveBeenCalledWith(OWNER, told, 'sock-planner');
    expect(realtime.broadcastToUserMock).toHaveBeenCalledWith(MEMBER, told, 'sock-planner');
    // It comes from no trip: no trip gains a place or hears of it.
    expect(await countRows(orm, Places)).toBe(0);
    expect(realtime.broadcastMock).not.toHaveBeenCalled();

    const listed = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(MEMBER));
    expect(listed.status).toBe(200);
    expect(listed.body.tours).toEqual([
      expect.objectContaining({ id, source: null, has_line: true, waypoint_count: 3, saved_by: 'owner' }),
    ]);
    const list = await request(server).get(`/api/addons/collections/${collectionId}`).set(as(MEMBER));
    expect(list.status).toBe(200);
    const places = list.body.places as Array<{ id: number; tour_place_id?: number | null }>;
    expect(places.find((place) => place.id === id)).toMatchObject({ tour_place_id: id, lat: 47, lng: 11 });

    const taken = await request(server)
      .post('/api/trips/6/tours/from-collection')
      .set(as(OWNER))
      .send({ collection_id: collectionId, collection_tour_id: id, include_waypoints: true });
    expect(taken.status).toBe(201);
    expect(taken.body.tour).toMatchObject({ name: 'Ridge walk', tour_type: 'hike', max_hiking_difficulty: 3 });
    expect(taken.body.provenance.takenOverFrom).toBeNull();
    expect(await countRows(orm, TourWaypoints, { place: taken.body.tour.place_id as number })).toBe(3);
  });

  it('keeps a hike planned in a list without a limit at T2, and a ski tour with its route build and planned legs', async () => {
    const hike = await plan(OWNER, tourBody({ max_hiking_difficulty: undefined }));
    expect(hike.status).toBe(201);
    expect(hike.body.tour.max_hiking_difficulty).toBe(2);

    const ski = await plan(
      OWNER,
      tourBody({
        name: 'Pistes',
        tour_type: 'ski',
        max_hiking_difficulty: null,
        ski_discipline: 'alpine',
        ski_options: { max_difficulty: 'advanced', lit_only: false },
        ski_route_build: '2026-11-02',
        ski_planned_legs: [0],
        // It names an import of a trip, which a list has none of: dropped, not refused.
        derived_from_place_id: 77,
      }),
    );
    expect(ski.status).toBe(201);
    expect(ski.body.tour).toMatchObject({
      tour_type: 'ski',
      ski_discipline: 'alpine',
      max_hiking_difficulty: null,
      derived_from_place_id: null,
      ski_options: { max_difficulty: 'advanced' },
      ski_route_build: '2026-11-02',
      ski_planned_legs: [0],
    });
    const stored = await findRow(orm, CollectionTours, { collectionPlace: ski.body.tour.place_id as number });
    expect(JSON.parse(String(stored?.ski_options))).toMatchObject({ build: '2026-11-02', planned_legs: [0] });
  });

  it('refuses planning in a list to a viewer, a stranger, no session, either addon off and what a trip tour write refuses', async () => {
    const viewer = await plan(MEMBER);
    expect(viewer.status).toBe(403);
    expect(viewer.body).toEqual({ error: 'You have read-only access to this list' });
    const stranger = await plan(OUTSIDER);
    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'Collection not found' });
    const anonymous = await request(server)
      .post(`/api/addons/collections/${collectionId}/tours/planned`)
      .send(tourBody());
    expect(anonymous.status).toBe(401);

    const onePoint = await plan(OWNER, tourBody({ waypoints: [{ lat: 47, lng: 11, role: 'start', sequence: 0 }] }));
    expect(onePoint.status).toBe(400);
    await updateRows(orm, TourTypes, { key: 'hike' }, { enabled: 0 });
    try {
      const switchedOff = await plan(OWNER);
      expect(switchedOff.status).toBe(400);
      expect(switchedOff.body).toEqual({ error: 'Tour type is not available' });
    } finally {
      await updateRows(orm, TourTypes, { key: 'hike' }, { enabled: 1 });
    }

    await setAddonEnabled(orm, 'collections', false);
    const noCollections = await plan(OWNER);
    expect(noCollections.status).toBe(404);
    expect(noCollections.body).toEqual({ error: 'Collections addon is not enabled' });
    await setAddonEnabled(orm, 'tours', false);
    const noTours = await plan(OWNER);
    expect(noTours.status).toBe(404);
    expect(noTours.body).toEqual({ error: 'Tours addon is not enabled' });
    expect(await countRows(orm, CollectionTours)).toBe(0);
    expect(realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });

  /** A kept tour's edit from the planner, from the socket named when there is one. */
  const edit = async (tourId: number, body: Record<string, unknown>, userId = OWNER, socketId?: string) =>
    request(server)
      .put(`/api/addons/collections/${collectionId}/tours/${tourId}`)
      .set({ ...as(userId), ...(socketId ? { 'X-Socket-Id': socketId } : {}) })
      .send(body);

  /** A kept tour as the planner opens it. */
  const planOf = async (tourId: number, userId = OWNER, list = collectionId) =>
    request(server).get(`/api/addons/collections/${list}/tours/${tourId}/plan`).set(as(userId));

  const LOOP = [
    [47.1, 11.1, 800],
    [47.11, 11.11, 900],
    [47.12, 11.12, 850],
  ];

  /** The planner's payload for an edit over a new line, the first point keeping the key it had. */
  const editedBody = (firstKey: string | undefined, overrides: Record<string, unknown> = {}) =>
    tourBody({
      name: 'Ridge loop',
      description: 'Over both saddles',
      route_geometry: LOOP,
      max_hiking_difficulty: 5,
      waypoints: [
        { lat: 47.1, lng: 11.1, role: 'start', sequence: 0, key: firstKey },
        { lat: 47.11, lng: 11.11, role: 'via', sequence: 1, name: 'Col' },
        { lat: 47.115, lng: 11.115, role: 'via', sequence: 2 },
        { lat: 47.12, lng: 11.12, role: 'end', sequence: 3 },
      ],
      ...overrides,
    });

  it('opens a kept tour in the planner for a member who may only read, and 404 for an unknown tour or a hidden list', async () => {
    const id = (await plan()).body.tour.place_id as number;
    const opened = await planOf(id, MEMBER);
    expect(opened.status).toBe(200);
    expect(opened.body.tour).toMatchObject({
      place_id: id,
      name: 'Ridge walk',
      tour_type: 'hike',
      max_hiking_difficulty: 3,
      planned: false,
      revision: 1,
    });
    const points = opened.body.waypoints as Array<{ role: string; key?: string }>;
    expect(points.map((point) => point.role)).toEqual(['start', 'via', 'end']);
    expect(points.every((point) => typeof point.key === 'string' && point.key.length > 0)).toBe(true);

    const unknown = await planOf(id + 1000);
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ error: 'Tour not found' });
    const hidden = await planOf(id, OUTSIDER);
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual({ error: 'Collection not found' });
    expect((await planOf(id, OWNER, id + 1000)).status).toBe(404);
  });

  it('saves a kept tour edited in the planner: its place, facet and points, at the next revision, told to every member', async () => {
    const planned = await plan();
    const id = planned.body.tour.place_id as number;
    const firstKey = (planned.body.waypoints as Array<{ key?: string }>)[0]?.key;
    realtime.broadcastToUserMock.mockClear();

    const saved = await edit(id, editedBody(firstKey, { expected_revision: 1 }), OWNER, 'sock-editor');
    expect(saved.status).toBe(200);
    expect(saved.body.tour).toMatchObject({
      place_id: id,
      name: 'Ridge loop',
      description: 'Over both saddles',
      tour_type: 'hike',
      max_hiking_difficulty: 5,
      origin: 'trek',
      revision: 2,
    });
    const points = saved.body.waypoints as Array<{ role: string; name?: string | null; key?: string }>;
    expect(points.map((point) => [point.role, point.name ?? null])).toEqual([
      ['start', null],
      ['via', 'Col'],
      ['via', null],
      ['end', null],
    ]);
    expect(points[0]?.key).toBe(firstKey);
    expect(points.every((point) => typeof point.key === 'string' && point.key.length > 0)).toBe(true);
    const told = { type: 'collections:updated', collectionId };
    expect(realtime.broadcastToUserMock).toHaveBeenCalledWith(OWNER, told, 'sock-editor');
    expect(realtime.broadcastToUserMock).toHaveBeenCalledWith(MEMBER, told, 'sock-editor');
    expect(realtime.broadcastMock).not.toHaveBeenCalled();
    expect(await countRows(orm, Places)).toBe(0);

    expect(await findRow(orm, CollectionPlaces, { id })).toMatchObject({
      name: 'Ridge loop',
      description: 'Over both saddles',
      route_geometry: JSON.stringify(LOOP),
      lat: 47.1,
      lng: 11.1,
    });
    expect(await findRow(orm, CollectionTours, { collectionPlace: id })).toMatchObject({
      max_hiking_difficulty: 5,
      origin: 'trek',
      revision: 2,
    });

    const reopened = await planOf(id, MEMBER);
    expect(reopened.body.tour).toMatchObject({ name: 'Ridge loop', max_hiking_difficulty: 5, revision: 2 });
    expect(reopened.body.waypoints).toHaveLength(4);
    const listed = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(MEMBER));
    expect(listed.body.tours).toEqual([
      expect.objectContaining({ id, name: 'Ridge loop', max_hiking_difficulty: 5, waypoint_count: 4, source: null }),
    ]);
  });

  it('keeps where a tour saved from a trip came from after an edit, and leaves that trip tour as it was', async () => {
    const source = await createTour();
    const kept = (await keep(source)).body.tour as { id: number };
    const run = editedBody(undefined, {
      tour_type: 'run',
      max_hiking_difficulty: null,
      run_profile: 'trail',
    });
    const saved = await edit(kept.id, run);
    expect(saved.status).toBe(200);
    expect(saved.body.tour).toMatchObject({ tour_type: 'run', run_profile: 'trail', revision: 2 });

    const listed = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(OWNER));
    expect(listed.body.tours).toEqual([
      expect.objectContaining({
        id: kept.id,
        name: 'Ridge loop',
        tour_type: 'run',
        source: { tripTitle: 'Alps', tourName: 'Ridge walk' },
      }),
    ]);
    const trip = await request(server).get(`/api/trips/5/tours/${source}`).set(as(OWNER));
    expect(trip.body.tour).toMatchObject({ name: 'Ridge walk', tour_type: 'hike', revision: 1 });
  });

  it("refuses an edit based on a revision the kept tour has moved past with the trip tour's 409, writing nothing", async () => {
    const id = (await plan()).body.tour.place_id as number;
    expect((await edit(id, editedBody(undefined, { name: 'First edit', expected_revision: 1 }))).status).toBe(200);
    realtime.broadcastToUserMock.mockClear();

    const stale = await edit(id, editedBody(undefined, { name: 'Stale edit', expected_revision: 1 }));
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({
      error: 'This tour was changed in the meantime',
      code: 'tour_revision_conflict',
      revision: 2,
    });
    expect((await planOf(id)).body.tour).toMatchObject({ name: 'First edit', revision: 2 });
    expect(await findRow(orm, CollectionPlaces, { id })).toMatchObject({ name: 'First edit' });
    expect(realtime.broadcastToUserMock).not.toHaveBeenCalled();

    // Naming no revision writes as a trip tour's save does.
    const unchecked = await edit(id, editedBody(undefined, { name: 'Unchecked edit' }));
    expect(unchecked.status).toBe(200);
    expect(unchecked.body.tour).toMatchObject({ name: 'Unchecked edit', revision: 3 });
  });

  it('refuses an edit to a viewer, for a tour of another list, with one point and with either addon off', async () => {
    const id = (await plan()).body.tour.place_id as number;
    const viewer = await edit(id, editedBody(undefined), MEMBER);
    expect(viewer.status).toBe(403);
    expect(viewer.body).toEqual({ error: 'You have read-only access to this list' });

    const other = await makeCollection(orm, OWNER, { name: 'Elsewhere' });
    const elsewhere = await request(server)
      .post(`/api/addons/collections/${other.id}/tours/planned`)
      .set(as(OWNER))
      .send(tourBody({ name: 'Elsewhere walk' }));
    expect(elsewhere.status).toBe(201);
    const otherId = elsewhere.body.tour.place_id as number;
    const crossed = await edit(otherId, editedBody(undefined));
    expect(crossed.status).toBe(404);
    expect(crossed.body).toMatchObject({ error: 'Tour not found' });
    expect((await planOf(otherId, OWNER, other.id)).body.tour).toMatchObject({ name: 'Elsewhere walk', revision: 1 });

    const onePoint = await edit(id, tourBody({ waypoints: [{ lat: 47, lng: 11, role: 'start', sequence: 0 }] }));
    expect(onePoint.status).toBe(400);
    realtime.broadcastToUserMock.mockClear();

    await setAddonEnabled(orm, 'collections', false);
    const noCollections = await edit(id, editedBody(undefined));
    expect(noCollections.status).toBe(404);
    expect(noCollections.body).toEqual({ error: 'Collections addon is not enabled' });
    await setAddonEnabled(orm, 'tours', false);
    const noTours = await edit(id, editedBody(undefined));
    expect(noTours.status).toBe(404);
    expect(noTours.body).toEqual({ error: 'Tours addon is not enabled' });
    expect(await findRow(orm, CollectionTours, { collectionPlace: id })).toMatchObject({ revision: 1 });
    expect(await findRow(orm, CollectionPlaces, { id })).toMatchObject({ name: 'Ridge walk' });
    expect(realtime.broadcastToUserMock).not.toHaveBeenCalled();
  });

  it('removes a kept tour for the owner only, and answers malformed ids, sessions and addons as the guards do', async () => {
    const source = await createTour();
    const kept = (await keep(source)).body.tour as { id: number };
    const path = `/api/addons/collections/${collectionId}/tours/${kept.id}`;
    expect((await request(server).delete(path).set(as(MEMBER))).status).toBe(403);
    const removed = await request(server).delete(path).set(as(OWNER));
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ success: true });
    expect((await request(server).delete(path).set(as(OWNER))).status).toBe(404);
    expect((await request(server).get(`/api/addons/collections/abc/tours`).set(as(OWNER))).status).toBe(404);
    const malformed = await request(server).get(`/api/addons/collections/${collectionId}/tours/x`).set(as(OWNER));
    expect(malformed.status).toBe(404);
    expect((await request(server).get(`/api/addons/collections/${collectionId}/tours`)).status).toBe(401);
    await setAddonEnabled(orm, 'collections', false);
    const noCollections = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(OWNER));
    expect(noCollections.body).toEqual({ error: 'Collections addon is not enabled' });
    await setAddonEnabled(orm, 'tours', false);
    const noTours = await request(server).get(`/api/addons/collections/${collectionId}/tours`).set(as(OWNER));
    expect(noTours.status).toBe(404);
    expect(noTours.body).toEqual({ error: 'Tours addon is not enabled' });
  });
});
