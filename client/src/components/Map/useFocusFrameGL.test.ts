import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { evenPadding } from '../../utils/mapViewport';
import { useFocusFrameGL } from './useFocusFrameGL';

// FE-COMP-FOCUSFRAMEGL-001 to FE-COMP-FOCUSFRAMEGL-004

type Props = Parameters<typeof useFocusFrameGL>[0];

const LINE: [number, number][] = [
  [48, 11],
  [48.2, 11.3],
];

function fakeMap() {
  return { fitBounds: vi.fn() };
}

function setup(over: Partial<Props> = {}) {
  const mapRef: { current: ReturnType<typeof fakeMap> | null } = { current: fakeMap() };
  const base: Props = {
    mapRef,
    newBounds: () => ({ extend: vi.fn() }),
    focusPoints: LINE,
    focusKey: '4',
    fitPadding: evenPadding(24),
    paddingOpts: evenPadding(60),
    enableMapbox3d: false,
    mapReady: false,
    onFrame: vi.fn(),
    ...over,
  };
  const view = renderHook((props: Props) => useFocusFrameGL(props), { initialProps: base });
  return { mapRef, base, ...view };
}

describe('useFocusFrameGL', () => {
  it('FE-COMP-FOCUSFRAMEGL-001: frames once on the margin it was given, and opens there with no flight', () => {
    const { mapRef, base, rerender } = setup();
    const map = mapRef.current;
    expect(map?.fitBounds).toHaveBeenCalledTimes(1);
    expect(map?.fitBounds.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ padding: evenPadding(24), duration: 0 })
    );
    expect(base.onFrame).toHaveBeenCalledTimes(1);
    rerender({ ...base, mapReady: true });
    expect(map?.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-FOCUSFRAMEGL-002: a map built anew under the same key is framed again once it loads (#2937)', () => {
    const { mapRef, base, rerender } = setup({ mapReady: true });
    const first = mapRef.current;
    const rebuilt = fakeMap();
    mapRef.current = rebuilt;
    rerender({ ...base, mapReady: false });
    rerender({ ...base, mapReady: true });
    expect(first?.fitBounds).toHaveBeenCalledTimes(1);
    expect(rebuilt.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('FE-COMP-FOCUSFRAMEGL-003: a new key frames again, an emptied frame leaves the map alone', () => {
    const { mapRef, base, rerender } = setup({ mapReady: true });
    const map = mapRef.current;
    rerender({ ...base, mapReady: true, focusPoints: [] });
    expect(map?.fitBounds).toHaveBeenCalledTimes(1);
    rerender({ ...base, mapReady: true, focusKey: '5' });
    expect(map?.fitBounds).toHaveBeenCalledTimes(2);
    expect(map?.fitBounds.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ duration: 400 }));
  });

  it('FE-COMP-FOCUSFRAMEGL-004: a frame without a key follows its points and margin, not the load', () => {
    const { mapRef, base, rerender } = setup({ focusKey: undefined, fitPadding: undefined });
    const map = mapRef.current;
    expect(map?.fitBounds.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ padding: evenPadding(60) }));
    rerender({ ...base, mapReady: true });
    expect(map?.fitBounds).toHaveBeenCalledTimes(1);
    rerender({ ...base, mapReady: true, focusPoints: [[47, 10], ...LINE] });
    expect(map?.fitBounds).toHaveBeenCalledTimes(2);
    mapRef.current = null;
    rerender({ ...base, mapReady: true, focusPoints: LINE });
    expect(map?.fitBounds).toHaveBeenCalledTimes(2);
  });
});
