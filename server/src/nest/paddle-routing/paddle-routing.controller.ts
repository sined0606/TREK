import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { TripAddonGuard } from '../addons/trip-addon.guard';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { PaddleRouteRequestDto } from './paddle-routing.dto';
import { PaddleRoutingService } from './paddle-routing.service';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { paddleRouteResponseSchema } from '@trek/shared';

/**
 * The paddle planning handler, which the two controllers below mount under
 * their own paths and guards. It is a base without a path or guards of its
 * own, rather than the trip route's class, because Nest's @UseGuards on a
 * subclass adds to the guards its parent declares instead of replacing them,
 * so a twin extending the trip route would still run TripAccessGuard.
 */
abstract class PaddleRoutingHandlers {
  constructor(private readonly routing: PaddleRoutingService) {}

  @Post('route')
  @HttpCode(200)
  @ResponseContract(paddleRouteResponseSchema)
  async route(@Body() body: PaddleRouteRequestDto) {
    return await this.routing.route(body);
  }
}

/**
 * POST /api/trips/:tripId/paddle/route: legs of a paddle tour planned on the
 * water (PAD-11). It reads and writes nothing of the trip; the trip in the
 * path only says whose planner asks, so anyone who can see the trip may.
 * TourPaddleRoutingController answers the same for a planner without a trip.
 */
@Controller('api/trips/:tripId/paddle')
@UseGuards(JwtAuthGuard, TripAccessGuard, TripAddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class PaddleRoutingController extends PaddleRoutingHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(routing: PaddleRoutingService) {
    super(routing);
  }
}

/**
 * POST /api/tours/paddle/route: the same planning for a planner that belongs
 * to no trip, such as one planning a tour in a list. It is open to anyone with
 * Tours on, on the instance or on one of their trips, as the tour library is;
 * the handler is the trip route's own.
 */
@Controller('api/tours/paddle')
@UseGuards(JwtAuthGuard, AddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TourPaddleRoutingController extends PaddleRoutingHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(routing: PaddleRoutingService) {
    super(routing);
  }
}
