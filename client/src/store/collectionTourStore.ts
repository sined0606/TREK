import type { CollectionTourItem } from '@trek/shared';
import { create } from 'zustand';
import { addListener, removeListener } from '../api/websocket';
import { collectionToursRepo } from '../repo/collectionToursRepo';
import { OnlineOnlyError } from '../repo/onlineOnly';
import type { WebSocketEvent } from '../types';
import { getApiErrorMessage } from '../utils/apiError';

/**
 * How far the open collection's tours are: asked for, there, or not to be had
 * right now; `off` while Tours is off for the user in every trip.
 */
type CollectionTourStatus = 'idle' | 'loading' | 'ready' | 'error' | 'offline' | 'off';

/** The answer the server gives while Tours is on neither for the instance nor in any of the user's trips. */
const TOURS_OFF = 'Tours addon is not enabled';

function failureOf(err: unknown): CollectionTourStatus {
  if (err instanceof OnlineOnlyError) return 'offline';
  return getApiErrorMessage(err, '') === TOURS_OFF ? 'off' : 'error';
}

interface CollectionTourState {
  /** The collections the tours are read for: the open list, or every list "All saved" shows a kept tour of. */
  collectionIds: number[];
  tours: CollectionTourItem[];
  status: CollectionTourStatus;
  /** Raised by every read: only the answer to the latest one is taken in. */
  loadSeq: number;
  load: (collectionIds: readonly number[]) => Promise<void>;
  clear: () => void;
}

const sameIds = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/**
 * LIB-03: the whole tours kept in the collections that are open: one list, or
 * on "All saved" (#2937) every list it shows a kept tour of, read side by side.
 * Read when they open, again when another member keeps or removes one
 * (watchCollectionTours), and never shown under other collections, not even
 * while those load. Reads can overlap (two members' changes in a row, the
 * first read and a change); only the latest one's answer counts, so an older
 * list never replaces a newer one.
 */
export const useCollectionTourStore = create<CollectionTourState>((set, get) => ({
  collectionIds: [],
  tours: [],
  status: 'idle',
  loadSeq: 0,
  load: async (wanted) => {
    const collectionIds = [...new Set(wanted)].sort((a, b) => a - b);
    const seq = get().loadSeq + 1;
    set({ loadSeq: seq });
    // Other collections' tours never show under these.
    if (!sameIds(get().collectionIds, collectionIds)) set({ collectionIds, tours: [], status: 'loading' });
    const current = () => get().loadSeq === seq && sameIds(get().collectionIds, collectionIds);
    try {
      const answers = await Promise.all(collectionIds.map((id) => collectionToursRepo.list(id)));
      if (current()) set({ tours: answers.flatMap((answer) => answer.tours), status: 'ready' });
    } catch (err: unknown) {
      if (current()) set({ status: failureOf(err) });
    }
  },
  clear: () => set((state) => ({ collectionIds: [], tours: [], status: 'idle', loadSeq: state.loadSeq + 1 })),
}));

/**
 * Keeps the open collections' tours current while their members work on them:
 * a `collections:updated` for one of them reads them again. Returns the
 * function that stops listening.
 */
export function watchCollectionTours(): () => void {
  const onEvent = (event: WebSocketEvent) => {
    const { collectionIds } = useCollectionTourStore.getState();
    const changed = event?.type === 'collections:updated' ? event.collectionId : null;
    if (typeof changed !== 'number' || !collectionIds.includes(changed)) return;
    void useCollectionTourStore.getState().load(collectionIds);
  };
  addListener(onEvent);
  return () => removeListener(onEvent);
}
