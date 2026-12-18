import { act, renderHook } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '../../../../tests/helpers/render';

const { routeWalkingTour, enrichTourElevations, tourRepo, draftRepo } = vi.hoisted(() => ({
  routeWalkingTour: vi.fn(),
  enrichTourElevations: vi.fn(),
  tourRepo: { create: vi.fn(), detail: vi.fn(), update: vi.fn(), savedLine: vi.fn() },
  draftRepo: { read: vi.fn(), keep: vi.fn(), flush: vi.fn(), forget: vi.fn() },
}));

vi.mock('./tourRouting', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tourRouting')>()),
  routeWalkingTour,
  enrichTourElevations,
}));
vi.mock('../../../repo/tourRepo', () => ({ tourRepo }));
vi.mock('../../../repo/tourDraftRepo', () => ({ tourDraftRepo: draftRepo }));

import { useTripStore } from '../../../store/tripStore';
import { TourPlannerRail } from './TourPlannerPanels';
import { useTourPlanner } from './useTourPlanner';

// FE-TOUR-LIST-001 to FE-TOUR-LIST-005

const routed = {
  coordinates: [
    [48, 11],
    [48.01, 11.02],
  ] as [number, number][],
  distanceMeters: 2200,
  durationSeconds: 1800,
};
const enriched: [number, number, number][] = [
  [48, 11, 500],
  [48.01, 11.02, 550],
];
const keptTour = {
  place_id: 42,
  name: 'Kept ridge',
  tour_type: 'hike' as const,
  distance: 2.2,
  elevation_gain: 50,
  elevation_loss: 0,
  duration: 30,
  difficulty: null,
  wanderer_ref: null,
  match_confidence: 1,
  max_hiking_difficulty: 2,
  planned: true,
  caution: false,
  revision: 3,
};
const keptPoints = [
  { lat: 48, lng: 11, role: 'start', sequence: 0 },
  { lat: 48.01, lng: 11.02, role: 'end', sequence: 1 },
];

function refusedForRevision() {
  const headers = new AxiosHeaders();
  return new AxiosError('refused', 'ERR', undefined, undefined, {
    status: 409,
    statusText: '',
    headers,
    config: { headers },
    data: { error: 'This tour was changed in the meantime', code: 'tour_revision_conflict', revision: 5 },
  });
}

function listPlanner() {
  const list = { create: vi.fn(), update: vi.fn(), detail: vi.fn() };
  const onSaved = vi.fn();
  const hook = renderHook(() => useTourPlanner({ tripId: null, list, canEdit: true, canAssign: false, onSaved }));
  return { ...hook, list, onSaved };
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(450);
  });
}

async function openKept(planner: ReturnType<typeof listPlanner>) {
  planner.list.detail.mockResolvedValue({ tour: keptTour, waypoints: keptPoints });
  await act(async () => {
    expect(await planner.result.current.openTour({ place_id: 42 })).toBe(true);
  });
  await settle();
}

describe('useTourPlanner in a list (no trip)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    routeWalkingTour.mockReset().mockResolvedValue(routed);
    enrichTourElevations.mockReset().mockResolvedValue(enriched);
    for (const fn of [...Object.values(tourRepo), ...Object.values(draftRepo)]) fn.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it('FE-TOUR-LIST-001: a new tour is created through the list, with no trip asked and no draft kept', async () => {
    const planner = listPlanner();
    planner.list.create.mockResolvedValue({ tour: { ...keptTour, place_id: 51, revision: 1 }, waypoints: [] });
    act(() => planner.result.current.startNewTour());
    act(() => {
      planner.result.current.addWaypoint(48, 11);
      planner.result.current.addWaypoint(48.01, 11.02);
      planner.result.current.setName('Ridge in the list');
    });
    await settle();
    expect(planner.result.current.tripId).toBeNull();
    expect(planner.result.current.canSave).toBe(true);
    await act(async () => {
      await planner.result.current.save();
    });
    expect(planner.list.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ridge in the list', tour_type: 'hike' })
    );
    expect(planner.list.create.mock.calls[0]?.[0]).not.toHaveProperty('expected_revision');
    expect(planner.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ tour: expect.objectContaining({ place_id: 51 }) })
    );
    expect(planner.result.current.editingPlaceId).toBe(51);
    expect(tourRepo.create).not.toHaveBeenCalled();
    planner.unmount();
    for (const fn of Object.values(draftRepo)) expect(fn).not.toHaveBeenCalled();
  });

  it('FE-TOUR-LIST-002: a kept tour opens through the list and is saved over it naming its revision', async () => {
    const planner = listPlanner();
    await openKept(planner);
    expect(planner.list.detail).toHaveBeenCalledWith(42, expect.any(AbortSignal));
    expect(planner.result.current.mode).toEqual({ type: 'edit-saved', placeId: 42 });
    expect(tourRepo.detail).not.toHaveBeenCalled();
    expect(tourRepo.savedLine).not.toHaveBeenCalled();
    planner.list.update.mockResolvedValue({ tour: { ...keptTour, revision: 4 }, waypoints: [] });
    act(() => planner.result.current.setName('Kept ridge, longer'));
    await settle();
    await act(async () => {
      await planner.result.current.save();
    });
    expect(planner.list.update).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ name: 'Kept ridge, longer', expected_revision: 3 })
    );
    expect(planner.result.current.revision.base).toBe(4);
    expect(tourRepo.update).not.toHaveBeenCalled();
  });

  it('FE-TOUR-LIST-003: a save refused for the revision keeps the draft and asks, as in a trip', async () => {
    const planner = listPlanner();
    await openKept(planner);
    planner.list.update.mockRejectedValue(refusedForRevision());
    act(() => planner.result.current.setName('Kept ridge, mine'));
    await settle();
    await act(async () => {
      expect(await planner.result.current.save()).toBeNull();
    });
    expect(planner.result.current.error).toBe('conflict');
    expect(planner.result.current.revision.conflict).toEqual({ revision: 5 });
    expect(planner.result.current.hasUnsavedChanges).toBe(true);
    expect(planner.onSaved).not.toHaveBeenCalled();
  });

  it('FE-TOUR-LIST-004: a kept tour that cannot be read is not opened', async () => {
    const planner = listPlanner();
    planner.list.detail.mockRejectedValue(new Error('gone'));
    await act(async () => {
      expect(await planner.result.current.openTour({ place_id: 42 })).toBe(false);
    });
    expect(planner.result.current.error).toBe('open');
    expect(planner.result.current.mode.type).toBe('neutral');
  });

  it('FE-TOUR-LIST-005: the rail offers nothing of the trip the store still holds: no trip places, days, file or keeping', async () => {
    useTripStore.setState({
      places: [{ id: 7, name: 'Hut', lat: 48.005, lng: 11.01 }],
      assignments: { '1': [{ id: 70, place: { id: 42 }, notes: null }] },
    } as never);
    const planner = listPlanner();
    await openKept(planner);
    render(<TourPlannerRail planner={planner.result.current} desktopLayout />);
    expect(screen.getByRole('heading', { name: 'Edit tour' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back to Tours' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('tour-planner-add-place')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tour-stage-day-loss')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /GPX/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('tour-planner-add-point')).toBeInTheDocument();
  });
});
