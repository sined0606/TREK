import { ADDON_IDS } from '../../addons';
import { CollectionTours } from '../../db/entities/CollectionTours.entity';
import type { CollectionTourRow, CollectionToursRepository } from '../../db/repositories/CollectionTours.repository';
import { AddonsService } from '../addons/addons.service';
import { CollectionsService } from '../collections/collections.service';
import type { KeepFromTrip, KeptTourCopyPort } from '../collections/kept-tour-copy.interface';
import { DomainError } from '../common/domain-error';
import { UnitOfWork } from '../database/unit-of-work';
import { PermissionsService } from '../permissions/permissions.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import { TripMembershipService } from '../trip-membership/trip-membership.service';
import {
  keptTourAsDetail,
  keptTourCopySource,
  keptTourItem,
  keptTourLine,
  keptTourMapLines,
  keptTourOrigin,
  keptTourPoints,
  keptTourRouteWrite,
  keptTourSnapshot,
  plannedTourSnapshot,
} from './collection-tours.helpers';
import { copyStart } from './tour-copy.helpers';
import { advanceTourRevision } from './tour-revision';
import { ToursService } from './tours.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import type {
  CollectionTourDetailResponse,
  CollectionTourListResponse,
  CollectionTourMapResponse,
  CollectionTourPlanRequest,
  CollectionTourSaveRequest,
  CollectionTourSaveResponse,
  CollectionTourTakeOverRequest,
  CollectionTourTarget,
  TourCreateResponse,
  TourDetailResponse,
} from '@trek/shared';

/** Who asks, as the permission check reads them. */
interface CollectionTourUser {
  id: number;
  role: string;
}

const tourNotFound = () => new DomainError(404, 'Tour not found', { code: 'tour_not_found' });

/**
 * LIB-03: whole tours kept in a collection and taken into a trip again. A
 * kept tour is an independent snapshot made through the tours' one copy
 * model; nothing keeps it in step with the tour it came from or with a tour
 * later made from it. It can be edited in its list, and an edit stays there:
 * nothing of it reaches the tour it came from or a tour made from it. Who may
 * see, keep, edit and remove one follows the collection's own roles; who may take one into a trip follows that trip's
 * `place_edit`, which the caller's guard checks. Both addons have to be on.
 */
@Injectable()
export class CollectionToursService implements KeptTourCopyPort {
  constructor(
    @InjectRepository(CollectionTours) private readonly kept: CollectionToursRepository,
    private readonly collections: CollectionsService,
    private readonly tours: ToursService,
    private readonly access: TripAccessService,
    private readonly membership: TripMembershipService,
    private readonly permissions: PermissionsService,
    private readonly addons: AddonsService,
    private readonly uow: UnitOfWork,
  ) {}

  /** The tours kept in a collection the user can see, the newest first. */
  async list(userId: number, collectionId: number): Promise<CollectionTourListResponse> {
    await this.assertCollectionsOn();
    await this.collections.assertAccess(userId, collectionId);
    return { tours: (await this.kept.listForCollection(collectionId)).map(keptTourItem) };
  }

  /** #2937: the lines of the tours kept in a collection the user can see, for drawing them on its map. */
  async mapLines(userId: number, collectionId: number): Promise<CollectionTourMapResponse> {
    await this.assertCollectionsOn();
    await this.collections.assertAccess(userId, collectionId);
    return { tours: keptTourMapLines(await this.kept.listForCollection(collectionId)) };
  }

  /** One kept tour with what taking it into a trip asks about: its line, its points and the trips it could go into. */
  async detail(user: CollectionTourUser, collectionId: number, tourId: number): Promise<CollectionTourDetailResponse> {
    const row = await this.readable(user.id, collectionId, tourId);
    return {
      tour: keptTourItem(row),
      line: keptTourLine(row),
      points: keptTourPoints(row),
      trips: await this.targets(user),
    };
  }

  /**
   * Keeps a saved tour of a trip the user can open in a collection they may
   * add to, as one independent snapshot. The tour is read inside the write, so
   * a tour gone meanwhile leaves nothing behind; the trip is not changed.
   */
  async save(
    userId: number,
    collectionId: number,
    body: CollectionTourSaveRequest,
    socketId?: string,
  ): Promise<CollectionTourSaveResponse> {
    await this.assertCollectionsOn();
    await this.collections.assertCanEdit(userId, collectionId);
    if (!(await this.access.findAccessible(body.source_trip_id, userId))) throw tourNotFound();
    // A trip with Tours off shows its tours nowhere, so it has none to keep either.
    if (!(await this.addons.isEnabledForTrip(body.source_trip_id, ADDON_IDS.TOURS))) throw tourNotFound();
    const [trip] = await this.kept.targetTrips([body.source_trip_id]);
    if (!trip) throw tourNotFound();
    const id = await this.uow.transactional(async () => {
      const kept = await this.keepSource(body.source_trip_id, body.source_place_id, trip.title, {
        collectionId,
        userId,
        name: body.name,
      });
      if (kept === null) throw tourNotFound();
      return kept;
    });
    await this.collections.notifyCollectionUsers(collectionId, socketId);
    return { tour: keptTourItem(await this.found(collectionId, id)) };
  }

  /**
   * Keeps a tour planned in the list itself, which comes from no trip: the
   * planner's payload checked as a trip tour write is, then kept as the
   * snapshot a tour saved from a trip is, and answered as the planner reads
   * a saved tour.
   */
  async createPlanned(
    userId: number,
    collectionId: number,
    body: CollectionTourPlanRequest,
    socketId?: string,
  ): Promise<TourCreateResponse> {
    await this.assertCollectionsOn();
    await this.collections.assertCanEdit(userId, collectionId);
    const write = await this.tours.routeWrite(body);
    const id = await this.uow.transactional(() =>
      this.kept.insertSnapshot(plannedTourSnapshot(write, { collectionId, userId })),
    );
    await this.collections.notifyCollectionUsers(collectionId, socketId);
    return keptTourAsDetail(await this.found(collectionId, id));
  }

  /** A kept tour as the planner reads a saved tour, for anyone who can see the list. */
  async planDetail(userId: number, collectionId: number, tourId: number): Promise<TourDetailResponse> {
    return keptTourAsDetail(await this.readable(userId, collectionId, tourId));
  }

  /**
   * Saves a kept tour edited in the planner, in its list only: whoever may add
   * a place to the list may edit one. The payload is checked as a trip tour
   * write is; inside one write the tour must still be in that list, its
   * revision is raised first (an edit naming a revision the tour has moved
   * past is refused with the trip tour's 409, P2C-03; one naming none writes
   * as a trip tour's does), then its place and facet are rewritten.
   */
  async updatePlanned(
    userId: number,
    collectionId: number,
    tourId: number,
    body: CollectionTourPlanRequest,
    socketId?: string,
  ): Promise<TourDetailResponse> {
    await this.assertCollectionsOn();
    await this.collections.assertCanEdit(userId, collectionId);
    const write = keptTourRouteWrite(await this.tours.routeWrite(body));
    await this.uow.transactional(async () => {
      if (!(await this.kept.findInCollection(collectionId, tourId))) throw tourNotFound();
      await advanceTourRevision(this.kept, tourId, body.expected_revision);
      if (!(await this.kept.updateRouteInCollection(collectionId, tourId, write))) throw tourNotFound();
    });
    await this.collections.notifyCollectionUsers(collectionId, socketId);
    return keptTourAsDetail(await this.found(collectionId, tourId));
  }

  /** Removes a kept tour from its collection; like a saved place, only its owner or an admin of it may. */
  async remove(userId: number, collectionId: number, tourId: number, socketId?: string): Promise<void> {
    await this.assertCollectionsOn();
    const role = await this.collections.roleOf(userId, collectionId);
    if (role === null) throw new DomainError(404, 'Collection not found', { code: 'collection_not_found' });
    if (role !== 'owner' && role !== 'admin') {
      throw new DomainError(403, 'Only an admin can remove tours from this list', { code: 'collection_role' });
    }
    if (!(await this.kept.deleteInCollection(collectionId, tourId))) throw tourNotFound();
    await this.collections.notifyCollectionUsers(collectionId, socketId);
  }

  /**
   * Makes a new tour of `tripId` from a kept tour of a collection the user can
   * see. The caller has checked the trip and `place_edit` on it. The points
   * come along only when asked for, in their order with their roles; left out,
   * the new tour keeps the kept line as it is and has no points. A kept tour
   * without a line cannot leave its points behind. The collection is not changed.
   */
  async takeOver(
    tripId: string,
    userId: number,
    body: CollectionTourTakeOverRequest,
    socketId?: string,
  ): Promise<TourCreateResponse> {
    const chosen = await this.readable(userId, body.collection_id, body.collection_tour_id);
    if (!body.include_waypoints && chosen.route_geometry === null) {
      throw new DomainError(409, 'This tour has no line yet, so its points have to come along', {
        code: 'kept_tour_needs_points',
        details: { code: 'kept_tour_needs_points' },
      });
    }
    return await this.tours.createFromKeptTour(
      tripId,
      // Read again inside the write: a kept tour removed meanwhile leaves no half-made tour behind.
      async () =>
        keptTourCopySource(await this.found(body.collection_id, body.collection_tour_id), body.include_waypoints),
      body.name ?? chosen.name,
      keptTourOrigin(chosen),
      socketId,
    );
  }

  /**
   * #2937: a list's places copied into a trip together; a kept tour among them
   * becomes a tour of the trip with all its points, inside the copy's own
   * transaction. The copy has checked the list and the trip already. A trip
   * with Tours off shows no tours, so there it stays the place it also is.
   */
  async copyIntoTrip(
    tripId: number,
    collectionId: number,
    collectionPlaceId: number,
    name: string,
  ): Promise<number | null> {
    if (!(await this.addons.isEnabledForTrip(tripId, ADDON_IDS.TOURS))) return null;
    const kept = await this.found(collectionId, collectionPlaceId);
    // A savepoint inside the copy's transaction, so the place and its tour are one write either way.
    return await this.uow.transactional(() =>
      this.tours.insertFromKeptTour(tripId, keptTourCopySource(kept, true), name, keptTourOrigin(kept)),
    );
  }

  /**
   * #2937: a trip's places saved into a list together; a tour among them is
   * kept whole, inside the save's own transaction. The save has checked the
   * list and the trip already; a trip with Tours off has no tours to keep.
   */
  async keepFromTrip(keep: KeepFromTrip): Promise<number | null> {
    if (!(await this.addons.isEnabledForTrip(keep.tripId, ADDON_IDS.TOURS))) return null;
    const [trip] = await this.kept.targetTrips([keep.tripId]);
    if (!trip) return null;
    // A savepoint inside the save's transaction, so the place and its tour are one write either way.
    return await this.uow.transactional(() => this.keepSource(keep.tripId, keep.placeId, trip.title, keep));
  }

  /**
   * Keeps a tour of a trip in a list and answers the new place's id; null when
   * the place is no tour of that trip, or one with neither a line nor points,
   * which has nothing a later tour could be made from.
   */
  private async keepSource(
    tripId: number,
    placeId: number,
    tripTitle: string,
    keep: { collectionId: number; userId: number; name?: string | null },
  ): Promise<number | null> {
    const source = await this.tours.readCopySource(tripId, placeId);
    if (!source || !copyStart(source)) return null;
    return await this.kept.insertSnapshot(
      keptTourSnapshot(source, { ...keep, name: keep.name ?? source.name, tripTitle }),
    );
  }

  /** A kept tour of a collection the user can see; the collection's own refusal when they cannot see it. */
  private async readable(userId: number, collectionId: number, tourId: number): Promise<CollectionTourRow> {
    await this.assertCollectionsOn();
    await this.collections.assertAccess(userId, collectionId);
    return await this.found(collectionId, tourId);
  }

  /** The kept tour, 404 when the collection holds no such tour. */
  private async found(collectionId: number, tourId: number): Promise<CollectionTourRow> {
    const row = await this.kept.findInCollection(collectionId, tourId);
    if (!row) throw tourNotFound();
    return row;
  }

  /**
   * Every trip the user can open that has Tours on, the newest first, each
   * saying whether they may add a tour to it. A trip with Tours off refuses
   * the take-over, so it is no target.
   */
  private async targets(user: CollectionTourUser): Promise<CollectionTourTarget[]> {
    const ids = await this.addons.tripsWithAddon(await this.membership.listAccessibleTripIds(user.id), ADDON_IDS.TOURS);
    const trips = new Map((await this.kept.targetTrips(ids)).map((trip) => [trip.id, trip]));
    const known = ids.flatMap((id) => {
      const trip = trips.get(id);
      return trip ? [trip] : [];
    });
    return await Promise.all(
      known.map(async (trip) => ({
        id: trip.id,
        title: trip.title,
        start_date: trip.start_date,
        end_date: trip.end_date,
        can_add: await this.permissions.checkPermission(
          'place_edit',
          user.role,
          trip.user_id,
          user.id,
          trip.user_id !== user.id,
        ),
      })),
    );
  }

  /** The Tours addon gates the routes; a kept tour lives in a collection, so the Collections addon has to be on too. */
  private async assertCollectionsOn(): Promise<void> {
    if (!(await this.addons.isAddonEnabled(ADDON_IDS.COLLECTIONS))) {
      throw new DomainError(404, 'Collections addon is not enabled', { code: 'addon_disabled' });
    }
  }
}
