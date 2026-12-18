import { describe, expect, it, vi } from 'vitest';
import type { TranslationFn } from '../../types';
import { collectionMenus, type CollectionMenuSource } from './collectionMenus';

// FE-PAGE-COLMENUS-001 to FE-PAGE-COLMENUS-004

const t: TranslationFn = (key) => key;

function source(overrides: Partial<CollectionMenuSource> = {}): CollectionMenuSource {
  return {
    activeId: 4,
    canEdit: true,
    setShowAddPlace: vi.fn(),
    setShowImport: vi.fn(),
    setShowImportFile: vi.fn(),
    toursOn: false,
    openTourEditor: vi.fn(),
    ...overrides,
  };
}

describe('collectionMenus', () => {
  it('FE-PAGE-COLMENUS-001: an editable list offers adding a place and the two imports, each opening its dialog', () => {
    const c = source();
    const menus = collectionMenus(c, t);
    expect(menus.add.map((e) => e.label)).toEqual(['collections.addPlace']);
    expect(menus.import.map((e) => e.label)).toEqual(['collections.importFromTrip', 'collections.file.importButton']);
    menus.add[0].run();
    menus.import[0].run();
    menus.import[1].run();
    expect(c.setShowAddPlace).toHaveBeenCalledWith(true);
    expect(c.setShowImport).toHaveBeenCalledWith(true);
    expect(c.setShowImportFile).toHaveBeenCalledWith(true);
  });

  it('FE-PAGE-COLMENUS-002: the "All saved" union has no entries', () => {
    expect(collectionMenus(source({ activeId: 'all' }), t)).toEqual({ add: [], import: [] });
  });

  it('FE-PAGE-COLMENUS-003: a list the user cannot edit has no entries', () => {
    expect(collectionMenus(source({ canEdit: false }), t)).toEqual({ add: [], import: [] });
    expect(collectionMenus(source({ canEdit: false, toursOn: true }), t)).toEqual({ add: [], import: [] });
  });

  it('FE-PAGE-COLMENUS-004: with Tours on, Add offers planning a new tour after adding a place, which opens the editor', () => {
    const c = source({ toursOn: true });
    const menus = collectionMenus(c, t);
    expect(menus.add.map((e) => e.label)).toEqual(['collections.addPlace', 'tours.planner.newTour']);
    menus.add[1].run();
    expect(c.openTourEditor).toHaveBeenCalledTimes(1);
  });
});
