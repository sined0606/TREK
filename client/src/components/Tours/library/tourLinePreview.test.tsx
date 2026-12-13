import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '../../../../tests/helpers/render';
import { TourLinePreview } from './tourPreviewParts';

// FE-TOUR-LINE-PREVIEW-001 (#2937)

const seen = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock('../../Map/MapViewAuto', () => ({
  MapViewAuto: (props: Record<string, unknown>) => {
    seen.props = props;
    return <div data-testid="preview-map" />;
  },
}));

describe('TourLinePreview', () => {
  it('FE-TOUR-LINE-PREVIEW-001: frames the line inside its own small box, not around the planner panels', () => {
    const line = [
      [49, 9.1],
      [49.02, 9.15],
    ];
    render(<TourLinePreview line={line} focusKey="4" status="ready" failedText="failed" />);
    expect(screen.getByTestId('preview-map')).toBeInTheDocument();
    expect(seen.props?.focusPoints).toEqual(line);
    // The renderers' default padding is wider than this 240 px box, so the fit gave up on it.
    expect(seen.props?.fitPadding).toEqual({ top: 24, right: 24, bottom: 24, left: 24 });
  });
});
