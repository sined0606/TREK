import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { TripAddonGuard } from '../addons/trip-addon.guard';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { TourPoiSearchDto } from './dto/tour-poi-search.dto';
import { TourPoiSearchService } from './tour-poi-search.service';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { tourPoiSearchResponseSchema } from '@trek/shared';

/**
 * The handlers of the search along a line, which the trip controller and its
 * trip-free twin below mount under their own paths and guards. It is a base
 * without a path or guards of its own because a subclass's @UseGuards adds to
 * its parent's instead of replacing them (see SkiRoutingHandlers in
 * ski-routing.controller.ts).
 */
abstract class TourPoiSearchHandlers {
  constructor(private readonly search: TourPoiSearchService) {}

  @Post('poi-search')
  @HttpCode(200)
  @ResponseContract(tourPoiSearchResponseSchema)
  async searchAlong(@Body() body: TourPoiSearchDto) {
    return await this.search.search(body);
  }
}

/**
 * PLN-02 POST /api/trips/:tripId/tours/poi-search: places along the line of
 * the tour being planned. A read, so anyone who sees the trip may ask; the
 * line comes in the body because the draft may not be saved yet.
 * TripFreePoiSearchController answers the same for a planner without a trip.
 */
@Controller('api/trips/:tripId/tours')
@UseGuards(JwtAuthGuard, TripAccessGuard, TripAddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TourPoiSearchController extends TourPoiSearchHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(search: TourPoiSearchService) {
    super(search);
  }
}

/**
 * POST /api/tours/poi-search: the same search for places along a line for a
 * planner that belongs to no trip, such as one planning a tour in a list. It is
 * open to anyone with Tours on, on the instance or on one of their trips; the
 * handlers are the trip route's own.
 */
@Controller('api/tours')
@UseGuards(JwtAuthGuard, AddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TripFreePoiSearchController extends TourPoiSearchHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(search: TourPoiSearchService) {
    super(search);
  }
}
