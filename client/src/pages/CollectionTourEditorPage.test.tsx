// FE-PAGE-COLTOUREDITOR-001 to FE-PAGE-COLTOUREDITOR-002
// The list's tour editor page is wiring only: the hook is mocked, and the rail
// and the map stage are stubs that show what they were handed.
import { fireEvent, render, screen } from '../../tests/helpers/render';
import CollectionTourEditorPage from './CollectionTourEditorPage';

const hook = vi.hoisted(() => ({
  value: {
    listName: 'Alps',
    canEdit: true,
    editorOpen: true,
    tourPlanner: { id: 'planner' },
    tourMap: { id: 'map' },
    locationSearch: { value: null, onChange: () => undefined },
    mapTileUrl: 'tiles',
    backToList: vi.fn(),
  },
}));

vi.mock('./collectionTourEditor/useCollectionTourEditor', () => ({ useCollectionTourEditor: () => hook.value }));
vi.mock('../components/Layout/Navbar', () => ({
  default: (p: { tripTitle?: string; onBack?: () => void }) => (
    <nav>
      <span data-testid="title">{p.tripTitle}</span>
      <button type="button" onClick={p.onBack}>
        nav-back
      </button>
    </nav>
  ),
}));
vi.mock('../components/Tours/planner/TourPlannerPanels', () => ({
  TourPlannerRail: (p: { planner: unknown; canEdit: boolean; canAssign: boolean; desktopLayout: boolean }) => (
    <div data-testid="rail">{JSON.stringify(p)}</div>
  ),
}));
vi.mock('./tripPlanner/TourPlannerMapStage', () => ({
  TourPlannerMapStage: (p: {
    tripId: number | null;
    tourPlanner: unknown;
    tourMap: unknown;
    canPlaceEdit: boolean;
  }) => (
    <div data-testid="stage">
      {JSON.stringify({
        tripId: p.tripId,
        tourPlanner: p.tourPlanner,
        tourMap: p.tourMap,
        canPlaceEdit: p.canPlaceEdit,
      })}
    </div>
  ),
}));

describe('CollectionTourEditorPage', () => {
  it('FE-PAGE-COLTOUREDITOR-001: puts the planner’s rail beside its map with no trip, under the list’s name', () => {
    render(<CollectionTourEditorPage />);
    expect(screen.getByTestId('title').textContent).toBe('Alps');
    expect(JSON.parse(screen.getByTestId('stage').textContent ?? '')).toEqual({
      tripId: null,
      tourPlanner: { id: 'planner' },
      tourMap: { id: 'map' },
      canPlaceEdit: true,
    });
    expect(JSON.parse(screen.getByTestId('rail').textContent ?? '')).toEqual({
      planner: { id: 'planner' },
      canEdit: true,
      canAssign: false,
      desktopLayout: true,
    });
    fireEvent.click(screen.getByText('nav-back'));
    expect(hook.value.backToList).toHaveBeenCalledTimes(1);
  });

  it('FE-PAGE-COLTOUREDITOR-002: waits with the rail until a tour is open', () => {
    hook.value = { ...hook.value, editorOpen: false };
    render(<CollectionTourEditorPage />);
    expect(screen.queryByTestId('rail')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
