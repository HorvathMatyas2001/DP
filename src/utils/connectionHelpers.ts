import {Tile, Grid, GridSize} from '../types';
import {Direction, DIRECTION_ORDER, getNeighborPosition, getOppositeDirection} from './direction';

export const getConnectionCount = (tile: Tile): number => {
    let count = 0;
    if (tile.connections.UP) count++;
    if (tile.connections.DOWN) count++;
    if (tile.connections.LEFT) count++;
    if (tile.connections.RIGHT) count++;
    return count;
};

/**
 * Returns directions that have a valid two-way connection to an existing neighbor component.
 */
export const getConnectedNeighborDirections = (
    grid: Grid,
    row: number,
    col: number,
): Direction[] => {
    const tile = grid[row]?.[col];
    if (!tile?.component) return [];

    return DIRECTION_ORDER.filter((direction) => {
        if (!tile.connections[direction]) return false;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, direction);
        const neighbor = grid[nRow]?.[nCol];
        return Boolean(neighbor?.component && neighbor.connections[getOppositeDirection(direction)]);
    });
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
 * Ensures adjacent component connections are symmetric.
 * If either side says a connection exists, both sides are set to true.
 * If one side has no component, both sides are cleared.
 */
export const normalizeBidirectionalConnections = (grid: Grid): void => {
    for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < grid[row].length; col++) {
            const tile = grid[row][col];
            if (!tile.component) continue;

            const dirs: Direction[] = ['RIGHT', 'DOWN'];
            for (const dir of dirs) {
                const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
                const neighbor = grid[nRow]?.[nCol];
                if (!neighbor) continue;

                const opposite = getOppositeDirection(dir);
                const hasConnection = tile.connections[dir] || neighbor.connections[opposite];

                if (!neighbor.component) {
                    tile.connections[dir] = false;
                    neighbor.connections[opposite] = false;
                    continue;
                }

                tile.connections[dir] = hasConnection;
                neighbor.connections[opposite] = hasConnection;
            }
        }
    }
};