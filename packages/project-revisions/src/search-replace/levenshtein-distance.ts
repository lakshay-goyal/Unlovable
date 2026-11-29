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
