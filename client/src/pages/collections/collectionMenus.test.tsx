import { describe, expect, it, vi } from 'vitest';
import type { TranslationFn } from '../../types';
import { collectionMenus, type CollectionMenuSource } from './collectionMenus';

// FE-PAGE-COLMENUS-001 to FE-PAGE-COLMENUS-003

const t: TranslationFn = (key) => key;

function source(overrides: Partial<CollectionMenuSource> = {}): CollectionMenuSource {
  return {
    activeId: 4,
    canEdit: true,
    setShowAddPlace: vi.fn(),
    setShowImport: vi.fn(),
    setShowImportFile: vi.fn(),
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
  });
});
