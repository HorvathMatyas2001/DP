import {Tile, Grid, GridSize} from '../types';

export const getConnectionCount = (tile: Tile): number => {
    let count = 0;
    if (tile.connections.UP) count++;
    if (tile.connections.DOWN) count++;
    if (tile.connections.LEFT) count++;
    if (tile.connections.RIGHT) count++;
    return count;
};

export const disconnectTile = (row: number, col: number, grid: Grid, gridSize: GridSize): void => {
    if (row > 0) {
        grid[row - 1][col].connections.DOWN = false;
        grid[row][col].connections.UP = false;
    }
    if (row < gridSize.rows - 1) {
        grid[row + 1][col].connections.UP = false;
        grid[row][col].connections.DOWN = false;
    }
    if (col > 0) {
        grid[row][col - 1].connections.RIGHT = false;
        grid[row][col].connections.LEFT = false;
    }
    if (col < gridSize.cols - 1) {
        grid[row][col + 1].connections.LEFT = false;
        grid[row][col].connections.RIGHT = false;
    }
};

export const connectTiles = (
    startRow: number,
    startCol: number,
    endRow: number,
    endCol: number,
    grid: Grid
): Grid | null => {
    const rowDiff = Math.abs(startRow - endRow);
    const colDiff = Math.abs(startCol - endCol);

    if ((rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1)) {
        const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}})));

        if (!newGrid[startRow][startCol].component || !newGrid[endRow][endCol].component) {
            return null;
        }

        if (startRow < endRow) {
            const currentState = newGrid[startRow][startCol].connections.DOWN;
            newGrid[startRow][startCol].connections.DOWN = !currentState;
            newGrid[endRow][endCol].connections.UP = !currentState;
        } else if (startRow > endRow) {
            const currentState = newGrid[startRow][startCol].connections.UP;
            newGrid[startRow][startCol].connections.UP = !currentState;
            newGrid[endRow][endCol].connections.DOWN = !currentState;
        } else if (startCol < endCol) {
            const currentState = newGrid[startRow][startCol].connections.RIGHT;
            newGrid[startRow][startCol].connections.RIGHT = !currentState;
            newGrid[endRow][endCol].connections.LEFT = !currentState;
        } else if (startCol > endCol) {
            const currentState = newGrid[startRow][startCol].connections.LEFT;
            newGrid[startRow][startCol].connections.LEFT = !currentState;
            newGrid[endRow][endCol].connections.RIGHT = !currentState;
        }

        return newGrid;
    }

    return null;
};

/**
 * Returns the direction from (fromRow, fromCol) toward (toRow, toCol).
 * Assumes the two tiles are adjacent (differs by exactly 1 in one axis).
 */
export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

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