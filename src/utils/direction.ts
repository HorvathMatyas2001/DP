export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

/** Iteration order used by valve/HV-pump segment visualization (LEFT, UP, DOWN, RIGHT). */
export const DIRECTION_ORDER: Direction[] = ['LEFT', 'UP', 'DOWN', 'RIGHT'];

/** Lookup table: row/col offsets and the opposite direction for each Direction. */
export const DIRECTION_MAP: Record<Direction, { rowOffset: number; colOffset: number; opposite: Direction }> = {
    UP:    { rowOffset: -1, colOffset:  0, opposite: 'DOWN'  },
    DOWN:  { rowOffset:  1, colOffset:  0, opposite: 'UP'    },
    LEFT:  { rowOffset:  0, colOffset: -1, opposite: 'RIGHT' },
    RIGHT: { rowOffset:  0, colOffset:  1, opposite: 'LEFT'  },
};

/** Returns the grid position of the neighbor in the given direction. */
export const getNeighborPosition = (row: number, col: number, direction: Direction): { row: number; col: number } => {
    const { rowOffset, colOffset } = DIRECTION_MAP[direction];
    return { row: row + rowOffset, col: col + colOffset };
};

/** Returns the opposite of the given direction. */
export const getOppositeDirection = (direction: Direction): Direction => {
    return DIRECTION_MAP[direction].opposite;
};

/**
 * Returns the direction from (fromRow, fromCol) toward (toRow, toCol).
 * Assumes the two tiles are adjacent (differs by exactly 1 in one axis).
 */
export const getDirectionBetween = (
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
): Direction => {
    if (toRow < fromRow) return 'UP';
    if (toRow > fromRow) return 'DOWN';
    if (toCol < fromCol) return 'LEFT';
    return 'RIGHT';
};