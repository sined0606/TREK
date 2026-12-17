import { ADDON_IDS } from '../../addons';
import { AddonGuard } from '../addons/addon.guard';
import { RequireAddon } from '../addons/require-addon.decorator';
import { TripAddonGuard } from '../addons/trip-addon.guard';
import { JwtAuthGuard } from '../auth-core/jwt-auth.guard';
import { ResponseContract } from '../common/response-contract';
import { TripAccessGuard } from '../permissions/trip-access.guard';
import { SkiAreaNearQueryDto, SkiRouteRequestDto } from './ski-routing.dto';
import { SkiRoutingService } from './ski-routing.service';
import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { skiAreaNearResponseSchema, skiNetworkResponseSchema, skiRouteResponseSchema } from '@trek/shared';

import type { Response } from 'express';

/**
 * The piste router's handlers, which the two controllers below mount under
 * their own paths and guards. It is a base without a path or guards of its
 * own, rather than the trip route's class, because Nest's @UseGuards on a
 * subclass adds to the guards its parent declares instead of replacing them,
 * so a twin extending the trip route would still run TripAccessGuard.
 */
abstract class SkiRoutingHandlers {
  constructor(private readonly routing: SkiRoutingService) {}

  /** POST .../ski/route: every leg planned on the pistes, or failed with its reason. */
  @Post('route')
  @HttpCode(200)
  @ResponseContract(skiRouteResponseSchema)
  async route(@Body() body: SkiRouteRequestDto) {
    return await this.routing.route(body);
  }

  /** GET .../ski/area-near: the ski area at a point; asking starts its download. */
  @Get('area-near')
  @ResponseContract(skiAreaNearResponseSchema)
  async areaNear(@Query() query: SkiAreaNearQueryDto) {
    return await this.routing.areaNear(query.lat, query.lng);
  }

  /** GET .../ski/network/:areaId: an area's runs, lifts and trails for the map, tagged by its checksum. */
  @Get('network/:areaId')
  @ResponseContract(skiNetworkResponseSchema)
  async network(@Param('areaId') areaId: string, @Res({ passthrough: true }) res: Response) {
    const { sha256, ...network } = await this.routing.network(areaId);
    res.setHeader('ETag', `"${sha256}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return network;
  }
}

/**
 * The piste router for a ski and winter tour (spec 7.2), at
 * /api/trips/:tripId/ski. It reads and writes nothing of the trip; the trip in
 * the path only says whose planner asks, so anyone who can see the trip may.
 * No route takes a point to the Places host: the areas are downloaded by id
 * and searched here. TourSkiRoutingController answers the same for a planner
 * without a trip.
 */
@Controller('api/trips/:tripId/ski')
@UseGuards(JwtAuthGuard, TripAccessGuard, TripAddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class SkiRoutingController extends SkiRoutingHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(routing: SkiRoutingService) {
    super(routing);
  }
}

/**
 * /api/tours/ski: the same piste router for a planner that belongs to no trip,
 * such as one planning a tour in a list. It is open to anyone with Tours on,
 * on the instance or on one of their trips, as the tour library is; the
 * handlers are the trip route's own.
 */
@Controller('api/tours/ski')
@UseGuards(JwtAuthGuard, AddonGuard)
@RequireAddon(ADDON_IDS.TOURS, 'Tours')
export class TourSkiRoutingController extends SkiRoutingHandlers {
  // Its own constructor, so Nest reads this class's parameter types.
  constructor(routing: SkiRoutingService) {
    super(routing);
  }
}
