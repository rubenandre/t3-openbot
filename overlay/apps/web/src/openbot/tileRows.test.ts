import { expect, it } from "vite-plus/test";

import { folderWidth, TILE_GAP, tileRowSizes } from "./tileRows";

it("fills every row evenly", () => {
  expect(tileRowSizes(4, 300)).toEqual([4, 4, 4, 4]);
  expect(tileRowSizes(5, 300)).toEqual([3, 3, 3, 2, 2]);
  expect(tileRowSizes(9, 300)).toEqual(Array(9).fill(3));
  expect(tileRowSizes(5, 500)).toEqual([5, 5, 5, 5, 5]);
  expect(tileRowSizes(2, 0)).toEqual([1, 1]);
  expect(tileRowSizes(0, 300)).toEqual([]);
});

it("gives folders in the grid the width of their tiles", () => {
  // Five 61px tiles with 6px gaps fill 329px.
  expect(folderWidth(1, 329, "grid")).toBeCloseTo(60.5);
  expect(folderWidth(2, 329, "grid")).toBeCloseTo(127.5);
  expect(folderWidth(9, 329, "grid")).toBeCloseTo(328.5);
});

it("fits small folders on one strip row and caps big ones at the full width", () => {
  const widths = [1, 1, 2, 4].map((count) => folderWidth(count, 321, "strip"));
  expect(widths).toEqual([60, 60, 60, 112]);
  expect(widths.reduce((sum, width) => sum + width, 3 * TILE_GAP)).toBeLessThanOrEqual(321);
  expect(folderWidth(40, 329, "strip")).toBe(329);
});
