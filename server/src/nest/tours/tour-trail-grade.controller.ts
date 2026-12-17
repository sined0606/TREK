import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { TripAddonGuard } from '../addons/trip-addon.guard';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { TourTrailGradeDto } from './dto/tour-trail-grade.dto';
import { TourTrailGradeService } from './tour-trail-grade.service';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { tourTrailGradeResponseSchema } from '@trek/shared';

/**
 * The handlers of the trail grade lookup, which the trip controller and its
 * trip-free twin below mount under their own paths and guards. It is a base
 * without a path or guards of its own because a subclass's @UseGuards adds to
 * its parent's instead of replacing them (see SkiRoutingHandlers in
 * ski-routing.controller.ts).
 */
abstract class TourTrailGradeHandlers {
  constructor(private readonly trailGrades: TourTrailGradeService) {}

  @Post('trail-grades')
  @HttpCode(200)
  @ResponseContract(tourTrailGradeResponseSchema)
  async grades(@Body() body: TourTrailGradeDto) {
    return await this.trailGrades.grades(body);
  }
}

/**
 * BIK-05, MAP-03 and MAP-04 POST /api/trips/:tripId/tours/trail-grades: what
 * OpenStreetMap records for the ways a tour runs on, the mountain bike and SAC
 * grades, the surface and the kind of way alike. A read, so anyone who sees
 * the trip may ask; the ways come in the body because the draft may not be
 * saved yet.
 * TripFreeTrailGradeController answers the same for a planner without a trip.
 */
@Controller('api/trips/:tripId/tours')
@UseGuards(JwtAuthGuard, TripAccessGuard, TripAddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TourTrailGradeController extends TourTrailGradeHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(trailGrades: TourTrailGradeService) {
    super(trailGrades);
  }
}

/**
 * POST /api/tours/trail-grades: the same trail grade lookup for a planner that
 * belongs to no trip, such as one planning a tour in a list. It is open to
 * anyone with Tours on, on the instance or on one of their trips; the handlers
 * are the trip route's own.
 */
@Controller('api/tours')
@UseGuards(JwtAuthGuard, AddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TripFreeTrailGradeController extends TourTrailGradeHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(trailGrades: TourTrailGradeService) {
    super(trailGrades);
  }
}
