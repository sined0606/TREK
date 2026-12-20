import { ADDON_IDS } from '../../addons';
import { canRead, canReadTrips, canWrite } from '../../mcp/scopes';
import { noAccess, permissionDenied } from '../../mcp/tools/_shared';
import {
  McpController,
  Tool,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_NON_IDEMPOTENT,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  errorResult,
  ok,
  type McpContext,
} from '../../nest-mcp';
import { allAddonsGate } from '../addons/addon-gate';
import { AddonsService } from '../addons/addons.service';
import { DomainError } from '../common/domain-error';
import { McpToolGuardsService } from '../mcp-shared/mcp-tool-guards.service';
import { TripAccessService } from '../trip-membership/trip-access.service';
import { CollectionToursService } from './collection-tours.service';
import { NotFoundException } from '@nestjs/common';
import {
  TOUR_REVISION_CONFLICT,
  collectionTourPlanRequestSchema,
  collectionTourSaveRequestSchema,
  collectionTourTakeOverRequestSchema,
  idSchema,
  tourCreateFieldsSchema,
  type CollectionTourPlanInput,
  type CollectionTourSaveRequest,
  type CollectionTourTakeOverRequest,
} from '@trek/shared';

const save = collectionTourSaveRequestSchema.shape;
const takeOver = collectionTourTakeOverRequestSchema.shape;
/** The planner's payload of a tour planned in a collection: the trip tour's fields but the import of a trip. */
const plan = tourCreateFieldsSchema.omit({ derived_from_place_id: true }).shape;

/** A kept tour is a tour that lives in a collection, so both addons have to be on. */
const keptToursOn = allAddonsGate(ADDON_IDS.TOURS, ADDON_IDS.COLLECTIONS);

/**
 * LIB-03: the whole tours a collection keeps, over the same service and the
 * same checks as REST. Reading and removing follow the collection's roles;
 * keeping one also needs the trip it comes from to be open to the user, and
 * taking one into a trip needs 'place_edit' on that trip.
 */
@McpController()
export class CollectionToursMcp {
  constructor(
    private readonly kept: CollectionToursService,
    private readonly access: TripAccessService,
    private readonly guards: McpToolGuardsService,
    // Read by the addon gate of every tool here.
    readonly addons: AddonsService,
  ) {}

  @Tool({
    name: 'list_collection_tours',
    description:
      "List the whole tours kept in a collection (a saved-places list), the newest first: name, type, distance in km, ascent and descent in metres, the planned times, how many control points it keeps, whether it has a line, the trip and tour it was saved from (null for a tour planned in the collection itself) and who saved it. Each is an independent snapshot; later changes to the tour it came from do not reach it. Values a tour does not have stay null. Each kept tour is also a place of the collection, positioned at its start: its id is that place's id, the tour_place_id the collection's places carry.",
    inputSchema: { collection_id: idSchema.describe('The collection to read') },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: keptToursOn,
    access: { group: 'collections', mode: 'read' },
  })
  async listCollectionTours(input: { collection_id: number }, ctx: McpContext) {
    return ok(await this.kept.list(ctx.userId, input.collection_id));
  }

  @Tool({
    name: 'get_collection_tour',
    description:
      'One tour kept in a collection, with what taking it into a trip asks about: its facts as list_collection_tours gives them (no trip and tour it was saved from for a tour planned in the collection itself), its line thinned to at most 400 points, its control points in order with their roles (start, via, end), names and whether they only shape the route, and every trip the user can open with can_add saying whether they may add a tour to it.',
    inputSchema: {
      collection_id: idSchema.describe('The collection the tour is kept in'),
      collection_tour_id: idSchema.describe('The kept tour, as list_collection_tours gives it'),
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: keptToursOn,
    access: (ctx) => canRead(ctx.scopes, 'collections') && canReadTrips(ctx.scopes),
  })
  async getCollectionTour(input: { collection_id: number; collection_tour_id: number }, ctx: McpContext) {
    const role = (await this.guards.isAdminUser(ctx.userId)) ? 'admin' : 'user';
    return ok(await this.kept.detail({ id: ctx.userId, role }, input.collection_id, input.collection_tour_id));
  }

  @Tool({
    name: 'save_tour_to_collection',
    description:
      'Keep a saved tour of a trip in a collection the user may add to, as an independent snapshot: its line, type, measures, settings and control points in order with their roles, and the trip and tour it came from. Its days, its links to places of the trip and the obstacle decisions taken there stay in the trip. Later changes to the tour do not reach the kept one, and the trip is not changed. Give name to keep it under another name. The kept tour is a place of the collection at its start: the id it answers is the id of that place.',
    inputSchema: {
      collection_id: idSchema.describe('The collection to keep the tour in'),
      source_trip_id: save.source_trip_id,
      source_place_id: save.source_place_id,
      name: save.name,
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: keptToursOn,
    access: (ctx) => canWrite(ctx.scopes, 'collections') && canReadTrips(ctx.scopes),
  })
  async saveTourToCollection(input: { collection_id: number } & CollectionTourSaveRequest, ctx: McpContext) {
    const { collection_id, ...body } = input;
    return ok(await this.kept.save(ctx.userId, collection_id, body));
  }

  @Tool({
    name: 'take_over_collection_tour',
    description:
      'Make a new, independent tour of a trip from a tour kept in a collection. include_waypoints must be said: true brings its control points along in their order with their roles, false keeps only its line as saved and adds no points (a kept tour without a line needs its points). It gets no days and no new places, remembers the trip and tour it was first saved from (a tour planned in the collection itself came from none), and neither the collection nor the tour it came from changes. Needs place_edit on the trip.',
    inputSchema: {
      tripId: idSchema.describe('The trip to add the tour to'),
      collection_id: takeOver.collection_id,
      collection_tour_id: takeOver.collection_tour_id,
      include_waypoints: takeOver.include_waypoints,
      name: takeOver.name,
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: keptToursOn,
    access: (ctx) => canWrite(ctx.scopes, 'trips') && canRead(ctx.scopes, 'collections'),
  })
  async takeOverCollectionTour(input: { tripId: number } & CollectionTourTakeOverRequest, ctx: McpContext) {
    const { tripId, ...body } = input;
    if (!(await this.access.findAccessible(tripId, ctx.userId))) return noAccess();
    if (!(await this.guards.hasTripPermission('place_edit', tripId, ctx.userId))) return permissionDenied();
    try {
      return ok(await this.kept.takeOver(String(tripId), ctx.userId, body));
    } catch (err: unknown) {
      // The copy model refuses a tour with nothing to copy the way LIB-02's take-over does.
      if (err instanceof NotFoundException) return errorResult('Tour not found.');
      throw err;
    }
  }

  @Tool({
    name: 'plan_collection_tour',
    description:
      "Plan a tour in a collection itself, with no trip: it is kept as a tour of the collection (a kept tour, and a place of the collection at its start, with no origin trip or tour) and read back as the planner reads a saved tour. The payload is the one create_tour takes (name, tour_type, waypoints of at least two points, route_geometry, the settings of its type) and is checked the same way. The line is the caller's to supply: plan it first (propose_tour, propose_hike, plan_paddle_route, plan_ski_route and so on, which need no trip for this) and pass its route_geometry and waypoints; nothing is routed here. The answer is the tour as saved, with its revision. Needs edit rights on the collection (a viewer is refused). Plan it only after the traveller said yes.",
    inputSchema: { collection_id: idSchema.describe('The collection to plan the tour in'), ...plan },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    when: keptToursOn,
    access: { group: 'collections', mode: 'write' },
  })
  async planCollectionTour(input: { collection_id: number } & CollectionTourPlanInput, ctx: McpContext) {
    const { collection_id, ...body } = input;
    return ok(await this.kept.createPlanned(ctx.userId, collection_id, collectionTourPlanRequestSchema.parse(body)));
  }

  @Tool({
    name: 'get_collection_tour_plan',
    description:
      'A tour kept in a collection as the planner reads a saved tour: the tour with its revision, its line and its waypoints in order. Read it before update_collection_tour: tour.revision is the expected_revision that edit needs.',
    inputSchema: {
      collection_id: idSchema.describe('The collection the tour is kept in'),
      collection_tour_id: idSchema.describe('The kept tour, as list_collection_tours gives it'),
    },
    annotations: TOOL_ANNOTATIONS_READONLY,
    when: keptToursOn,
    access: { group: 'collections', mode: 'read' },
  })
  async getCollectionTourPlan(input: { collection_id: number; collection_tour_id: number }, ctx: McpContext) {
    return ok(await this.kept.planDetail(ctx.userId, input.collection_id, input.collection_tour_id));
  }

  @Tool({
    name: 'update_collection_tour',
    description:
      'Save a tour kept in a collection again, as the planner does: the whole plan as plan_collection_tour takes it, replacing the kept tour in its list only (the tour it was saved from is not changed). expected_revision is tour.revision from get_collection_tour_plan; a tour changed since is refused as a conflict, read it again with get_collection_tour_plan. Needs edit rights on the collection (a viewer is refused). Change it only after the traveller said yes.',
    inputSchema: {
      collection_id: idSchema.describe('The collection the tour is kept in'),
      collection_tour_id: idSchema.describe('The kept tour to change'),
      ...plan,
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    when: keptToursOn,
    access: { group: 'collections', mode: 'write' },
  })
  async updateCollectionTour(
    input: { collection_id: number; collection_tour_id: number } & CollectionTourPlanInput,
    ctx: McpContext,
  ) {
    const { collection_id, collection_tour_id, ...body } = input;
    try {
      return ok(
        await this.kept.updatePlanned(
          ctx.userId,
          collection_id,
          collection_tour_id,
          collectionTourPlanRequestSchema.parse(body),
        ),
      );
    } catch (err: unknown) {
      if (err instanceof DomainError && err.code === TOUR_REVISION_CONFLICT) {
        return errorResult(
          'The tour was changed since it was read (conflict). Read it again with get_collection_tour_plan and send its current revision as expected_revision.',
        );
      }
      throw err;
    }
  }

  @Tool({
    name: 'delete_collection_tour',
    description:
      'Remove a tour kept in a collection. Only the collection’s owner or an admin of it may. The place of the collection it is goes with it. Tours already made from it in trips stay as they are.',
    inputSchema: {
      collection_id: idSchema.describe('The collection the tour is kept in'),
      collection_tour_id: idSchema.describe('The kept tour to remove'),
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    when: keptToursOn,
    access: { group: 'collections', mode: 'write' },
  })
  async deleteCollectionTour(input: { collection_id: number; collection_tour_id: number }, ctx: McpContext) {
    await this.kept.remove(ctx.userId, input.collection_id, input.collection_tour_id);
    return ok({ success: true });
  }
}
