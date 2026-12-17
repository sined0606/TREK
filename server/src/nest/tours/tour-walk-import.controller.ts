import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { TripAddonGuard } from '../addons/trip-addon.guard';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { RequirePermission, TripAccessGuard } from '../permissions/trip-access.guard';
import { WalkImportPreviewDto } from './dto/tour-walk-import.dto';
import { TourWalkImportService } from './tour-walk-import.service';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { walkImportPreviewResponseSchema } from '@trek/shared';

/**
 * The handlers of the walk preview, which the trip controller and its trip-free
 * twin below mount under their own paths and guards. It is a base without a
 * path or guards of its own because a subclass's @UseGuards adds to its
 * parent's instead of replacing them (see SkiRoutingHandlers in
 * ski-routing.controller.ts).
 */
abstract class TourWalkImportHandlers {
  constructor(private readonly walkImport: TourWalkImportService) {}

  @RequirePermission('place_edit')
  @Post('import/google-maps/preview')
  @HttpCode(200)
  @ResponseContract(walkImportPreviewResponseSchema)
  async preview(@Body() body: WalkImportPreviewDto) {
    return await this.walkImport.preview(body.url);
  }
}

/**
 * CW-07 POST /api/trips/:tripId/tours/import/google-maps/preview: a Google
 * Maps walking route read into its stops; nothing is stored. Like the GPX
 * preview, the addon off or a trip out of reach answers 404, and a member who
 * may not edit places 403, since what comes next creates a tour.
 * TripFreeWalkImportController answers the same for a planner without a trip.
 */
@Controller('api/trips/:tripId/tours')
@UseGuards(JwtAuthGuard, TripAccessGuard, TripAddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TourWalkImportController extends TourWalkImportHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(walkImport: TourWalkImportService) {
    super(walkImport);
  }
}

/**
 * POST /api/tours/import/google-maps/preview: the same Google Maps walk preview
 * for a planner that belongs to no trip, such as one planning a tour in a list.
 * It is open to anyone with Tours on, on the instance or on one of their trips;
 * the handlers are the trip route's own. The place_edit permission on the
 * handler is read by TripAccessGuard alone, so it is not checked here, where
 * there is no trip and no such guard. That is intended: the preview reads and
 * writes nothing of anyone's, it only resolves and reads a Google Maps link,
 * and every user may plan a walk in a list of their own.
 */
@Controller('api/tours')
@UseGuards(JwtAuthGuard, AddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TripFreeWalkImportController extends TourWalkImportHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(walkImport: TourWalkImportService) {
    super(walkImport);
  }
}
