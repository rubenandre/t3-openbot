export const TILE_GAP = 6;
const MIN_TILE_WIDTH = 60;

function tilesPerRow(width: number): number {
  return Math.max(1, Math.floor((width + TILE_GAP) / (MIN_TILE_WIDTH + TILE_GAP)));
}

/** How many tiles share each tile's row, so every row fills the width and rows differ by at most one. */
export function tileRowSizes(count: number, width: number): number[] {
  const perRow = tilesPerRow(width);
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: rows }, (_, row) =>
    Math.floor((count + rows - 1 - row) / rows),
  ).flatMap((size) => Array.from({ length: size }, () => size));
}

/** "grid" gives each bot in a folder a tile's width; "strip" packs them so folders share a row. */
export type FolderLayout = "strip" | "grid";

const FOLDER_INSET = 8;

/** The least width of a bot inside a folder; more bots than fit go on another line. */
export function folderBotWidth(layout: FolderLayout): number {
  return layout === "strip" ? 26 : MIN_TILE_WIDTH - FOLDER_INSET;
}

/** The width a folder asks for before folders in a row grow to fill it. */
export function folderWidth(count: number, width: number, layout: FolderLayout): number {
  if (layout === "strip") {
    return Math.min(width, Math.max(MIN_TILE_WIDTH, count * folderBotWidth(layout) + FOLDER_INSET));
  }
  const perRow = tilesPerRow(width);
  const tile = (width - (perRow - 1) * TILE_GAP) / perRow;
  const span = Math.min(count, perRow);
  // A hair under, so rounding never wraps a folder early.
  return Math.max(0, span * tile + (span - 1) * TILE_GAP - 0.5);
}
