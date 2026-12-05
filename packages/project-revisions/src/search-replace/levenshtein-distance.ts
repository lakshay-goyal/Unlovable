// Levenshtein distance: the fewest single-character insertions, deletions or
// substitutions to turn one text into the other. Used by the fuzzy matcher.
//
// Worked example, "ab" -> "ac". Each cell holds the distance between the
// first i letters of "ab" (rows) and the first j letters of "ac" (columns):
//
//         ""  a   c
//     ""   0  1   2
//     a    1  0   1
//     b    2  1   1   <- bottom-right: one substitution (b -> c)
//
// We only ever need the row above, so we keep two rows instead of the grid.

export function calculateLevenshteinDistance(first: string, second: string): number {
  // Row 0: turning "" into the first j letters of `second` takes j insertions.
  let previousRow: number[] = [];
  for (let columnIndex = 0; columnIndex <= second.length; columnIndex++) {
    previousRow.push(columnIndex);
  }

  for (let rowIndex = 1; rowIndex <= first.length; rowIndex++) {
    // Column 0: turning the first i letters into "" takes i deletions.
    const currentRow: number[] = [rowIndex];
    for (let columnIndex = 1; columnIndex <= second.length; columnIndex++) {
      const isSameLetter = first[rowIndex - 1] === second[columnIndex - 1];
      const substitutionCost = previousRow[columnIndex - 1]! + (isSameLetter ? 0 : 1);
      const deletionCost = previousRow[columnIndex]! + 1;
      const insertionCost = currentRow[columnIndex - 1]! + 1;
      currentRow.push(Math.min(substitutionCost, deletionCost, insertionCost));
    }
    previousRow = currentRow;
  }

  return previousRow[second.length]!;
}

/**
 * Levenshtein distance that gives up once it is known to exceed
 * `maximumDistance`. Only cells within `maximumDistance` of the diagonal are
 * computed, and the scan stops as soon as a whole row is over the limit, so the
 * cost is about `first.length * (2 * maximumDistance + 1)` at worst and usually
 * far less. Returns the exact distance when it is at most `maximumDistance`,
 * otherwise `maximumDistance + 1`, plus how many cells were computed so the
 * caller can cap its total work.
 */
export function calculateBoundedLevenshteinDistance(
  first: string,
  second: string,
  maximumDistance: number
): { distance: number; cellsComputed: number } {
  const overLimit = maximumDistance + 1;
  if (Math.abs(first.length - second.length) > maximumDistance) {
    return { distance: overLimit, cellsComputed: 0 };
  }

  const columnCount = second.length;
  let previousRow = new Int32Array(columnCount + 1).fill(overLimit);
  let currentRow = new Int32Array(columnCount + 1).fill(overLimit);
  for (let columnIndex = 0; columnIndex <= Math.min(columnCount, maximumDistance); columnIndex++) {
    previousRow[columnIndex] = columnIndex;
  }

  let cellsComputed = 0;
  for (let rowIndex = 1; rowIndex <= first.length; rowIndex++) {
    const firstColumn = Math.max(1, rowIndex - maximumDistance);
    const lastColumn = Math.min(columnCount, rowIndex + maximumDistance);
    // The cell left of the band: column 0 is i deletions, anything else is outside the band.
    currentRow[firstColumn - 1] =
      firstColumn === 1 && rowIndex <= maximumDistance ? rowIndex : overLimit;
    let rowMinimum = currentRow[firstColumn - 1]!;
    for (let columnIndex = firstColumn; columnIndex <= lastColumn; columnIndex++) {
      const isSameLetter = first[rowIndex - 1] === second[columnIndex - 1];
      const substitutionCost = previousRow[columnIndex - 1]! + (isSameLetter ? 0 : 1);
      const deletionCost = previousRow[columnIndex]! + 1;
      const insertionCost = currentRow[columnIndex - 1]! + 1;
      const cell = Math.min(substitutionCost, deletionCost, insertionCost, overLimit);
      currentRow[columnIndex] = cell;
      if (cell < rowMinimum) rowMinimum = cell;
    }
    cellsComputed += lastColumn - firstColumn + 1;
    // Every path to the bottom-right corner crosses this row, so the distance is at least its minimum.
    if (rowMinimum > maximumDistance) return { distance: overLimit, cellsComputed };
    [previousRow, currentRow] = [currentRow, previousRow];
  }

  return { distance: Math.min(previousRow[columnCount]!, overLimit), cellsComputed };
}
