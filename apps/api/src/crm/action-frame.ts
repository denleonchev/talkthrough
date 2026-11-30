import type { Locator } from 'playwright';

// Inside the element: outside it, the edge of the CRM menu would cut the frame off.
const FRAME = { outline: '3px solid #f59e0b', outlineOffset: '-3px' };

/** The frame disappears by itself and doesn't move anything on the page. */
export async function showFrame(target: Locator, durationMs: number) {
  await target.evaluateAll(
    (elements, { frame, duration }) => {
      for (const element of elements) element.animate([frame, frame], { duration });
    },
    { frame: FRAME, duration: durationMs },
  );
}
