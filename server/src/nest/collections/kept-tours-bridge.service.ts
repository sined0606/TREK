import { KEPT_TOUR_COPY, type KeepFromTrip, type KeptTourCopyPort } from './kept-tour-copy.interface';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/**
 * #2937: the collections' way to the tours module's kept tours, looked up at
 * call time (see {@link KEPT_TOUR_COPY}). Without it, a kept tour is copied
 * and a trip's tour saved as the place each also is.
 */
@Injectable()
export class KeptToursBridge {
  constructor(private readonly moduleRef: ModuleRef) {}

  /**
   * A saved place copied into a trip: a kept tour as a tour of it where the
   * tours module takes it, else the place `asPlace` writes. Answers the new
   * trip place and whether it is a tour.
   */
  async intoTrip(
    tripId: number,
    saved: { id: number; collection_id: number; name: string; tour_place_id: number | null },
    asPlace: () => Promise<number>,
  ): Promise<{ id: number; tour: boolean }> {
    const port = saved.tour_place_id === null ? null : this.port();
    const tour = port ? await port.copyIntoTrip(tripId, saved.collection_id, saved.id, saved.name) : null;
    return tour === null ? { id: await asPlace(), tour: false } : { id: tour, tour: true };
  }

  /** A trip's place saved into a list: a tour kept whole where the tours module keeps it, else the place `asPlace` writes. */
  async keepOrSave(keep: KeepFromTrip, asPlace: () => Promise<number>): Promise<number> {
    return (await this.keepFromTrip(keep)) ?? (await asPlace());
  }

  /** {@link KeptTourCopyPort.keepFromTrip}, or null where nothing provides it. */
  async keepFromTrip(keep: KeepFromTrip): Promise<number | null> {
    return (await this.port()?.keepFromTrip(keep)) ?? null;
  }

  private port(): KeptTourCopyPort | null {
    try {
      return this.moduleRef.get<KeptTourCopyPort>(KEPT_TOUR_COPY, { strict: false });
    } catch {
      return null;
    }
  }
}
