import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import type { MenuEntry } from '../shared/EntryMenu';
import { CollectionActionMenu, type CollectionActionVariant } from './CollectionActionMenu';

// FE-COMP-COLACTION-001 to FE-COMP-COLACTION-005

const entry = (key: string, label: string, run = vi.fn()): MenuEntry => ({ key, icon: null, label, run });

function menu(entries: MenuEntry[], variant: CollectionActionVariant = 'cta') {
  return render(
    <CollectionActionMenu entries={entries} label="Add" icon={<i data-testid="icon" />} variant={variant} />
  );
}

describe('CollectionActionMenu', () => {
  it('FE-COMP-COLACTION-001: no entries draw nothing', () => {
    const { container } = menu([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('FE-COMP-COLACTION-002: one entry is no menu: the button carries its label and runs it', () => {
    const run = vi.fn();
    menu([entry('a', 'Add a place', run)]);
    const button = screen.getByRole('button', { name: 'Add a place' });
    expect(button).not.toHaveAttribute('aria-haspopup');
    fireEvent.click(button);
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('FE-COMP-COLACTION-003: two entries open a menu of both, and the picked one runs', () => {
    const first = vi.fn();
    const second = vi.fn();
    menu([entry('a', 'Add a place', first), entry('b', 'Plan new tour', second)]);
    const button = screen.getByRole('button', { name: 'Add' });
    expect(button).toHaveAttribute('aria-haspopup', 'true');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    // The open menu's button is marked as the filter row marks an open dropdown.
    expect(button).toHaveClass('col-cta', 'open');
    expect(screen.getByRole('group', { name: 'Add' }).textContent).toBe('Add a placePlan new tour');
    fireEvent.click(screen.getByText('Plan new tour'));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it.each<[CollectionActionVariant, string]>([
    ['add', 'col-filter-btn col-filter-add'],
    ['icon', 'col-filter-btn col-filter-icon'],
    ['cta', 'col-cta'],
    ['cta-ghost', 'col-cta col-cta-ghost'],
  ])('FE-COMP-COLACTION-004: the %s variant looks like %s', (variant, classes) => {
    menu([entry('a', 'One'), entry('b', 'Two')], variant);
    expect(screen.getByRole('button', { name: 'Add' })).toHaveClass(...classes.split(' '));
  });

  it('FE-COMP-COLACTION-005: the icon variants carry the name as label only, the CTAs show it', () => {
    const { unmount } = menu([entry('a', 'One'), entry('b', 'Two')], 'icon');
    expect(screen.getByRole('button', { name: 'Add' })).toHaveTextContent('');
    unmount();
    menu([entry('a', 'One'), entry('b', 'Two')], 'cta');
    expect(screen.getByRole('button', { name: 'Add' })).toHaveTextContent('Add');
  });
});
