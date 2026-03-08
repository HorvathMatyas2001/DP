import { Grid} from '../types';

export interface SimulationError {
    row: number;
    col: number;
    message: string;
}

export interface SimulationResult {
    updatedGrid: Grid;
    errors: SimulationError[];
}

const PUMP_COMPONENT_IDS = ['pumping-stand', 'hv-pump', 'fore-vacuum'];
const PUMP_DAMAGE_MESSAGE = 'Pump may be damaged while running with opened venting valve';

/**
 * Get all connected tiles starting from a specific position
 */
const getConnectedTiles = (
    grid: Grid,
    startRow: number,
    startCol: number,
    visited: Set<string> = new Set()
): { row: number; col: number }[] => {
    const key = `${startRow},${startCol}`;

    if (visited.has(key)) return [];
    visited.add(key);

    const tile = grid[startRow]?.[startCol];
    if (!tile || !tile.component) return [];

    const connected: { row: number; col: number }[] = [{ row: startRow, col: startCol }];

    // Check all four directions
    if (tile.connections.UP && startRow > 0) {
        const upTile = grid[startRow - 1][startCol];
        if (upTile.connections.DOWN) {
            connected.push(...getConnectedTiles(grid, startRow - 1, startCol, visited));
        }
    }

    if (tile.connections.DOWN && startRow < grid.length - 1) {
        const downTile = grid[startRow + 1][startCol];
        if (downTile.connections.UP) {
            connected.push(...getConnectedTiles(grid, startRow + 1, startCol, visited));
        }
    }

    if (tile.connections.LEFT && startCol > 0) {
        const leftTile = grid[startRow][startCol - 1];
        if (leftTile.connections.RIGHT) {
            connected.push(...getConnectedTiles(grid, startRow, startCol - 1, visited));
        }
    }

    if (tile.connections.RIGHT && startCol < grid[0].length - 1) {
        const rightTile = grid[startRow][startCol + 1];
        if (rightTile.connections.LEFT) {
            connected.push(...getConnectedTiles(grid, startRow, startCol + 1, visited));
        }
    }

    return connected;
};


const hasOpenVentingValve = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): boolean => connectedTiles.some(({ row, col }) => {
    const tile = grid[row][col];
    return tile.component?.id === 'venting-valve' && tile.state.control === 'open';
});

const hasActivePump = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): boolean => connectedTiles.some(({ row, col }) => {
    const tile = grid[row][col];
    return PUMP_COMPONENT_IDS.includes(tile.component?.id || '') && tile.state.control === 'on';
});

const setConnectedVacuumUnknown = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
) => {
    connectedTiles.forEach(({ row, col }) => {
        grid[row][col].state.vacuum = 'unknown';
    });
};

export const activatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    const tile = newGrid[row][col];

    if (!PUMP_COMPONENT_IDS.includes(tile.component?.id || '')) {
        return {updatedGrid: grid, errors: []};
    }

    const connectedTiles = getConnectedTiles(newGrid, row, col);

    newGrid[row][col].state.control = 'on';

    if (hasOpenVentingValve(newGrid, connectedTiles)) {
        setConnectedVacuumUnknown(newGrid, connectedTiles);
        return { updatedGrid: newGrid, errors: [] };
    }

    const vacuumLevel = tile.component?.id === 'fore-vacuum' ? 'forevacuum' : 'vacuum';
    connectedTiles.forEach(({ row: r, col: c }) => {
        newGrid[r][c].state.vacuum = vacuumLevel;
    });

    return { updatedGrid: newGrid, errors: [] };
};

export const deactivatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    newGrid[row][col].state.control = 'off';

    return { updatedGrid: newGrid, errors: [] };
};

export const openVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    const tile = newGrid[row][col];

    if (tile.component?.id !== 'venting-valve') {
        return { updatedGrid: grid, errors: [] };
    }

    const connectedTiles = getConnectedTiles(newGrid, row, col);

    newGrid[row][col].state.control = 'open';

    if (hasActivePump(newGrid, connectedTiles)) {
        setConnectedVacuumUnknown(newGrid, connectedTiles);
        return { updatedGrid: newGrid, errors: [] };
    }

    connectedTiles.forEach(({ row: r, col: c }) => {
        newGrid[r][c].state.vacuum = 'air';
    });

    return { updatedGrid: newGrid, errors: [] };
};

export const closeVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    newGrid[row][col].state.control = 'closed';

    return { updatedGrid: newGrid, errors: [] };
};

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];
    const visitedSystems = new Set<string>();

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;

            const key = `${rowIndex},${colIndex}`;
            if (visitedSystems.has(key)) return;

            const connectedTiles = getConnectedTiles(grid, rowIndex, colIndex);
            connectedTiles.forEach(({ row: r, col: c }) => visitedSystems.add(`${r},${c}`));

            if (hasOpenVentingValve(grid, connectedTiles) && hasActivePump(grid, connectedTiles)) {
                connectedTiles.forEach(({ row: r, col: c }) => {
                    const connectedTile = grid[r][c];
                    if (PUMP_COMPONENT_IDS.includes(connectedTile.component?.id || '') && connectedTile.state.control === 'on') {
                        errors.push({ row: r, col: c, message: PUMP_DAMAGE_MESSAGE });
                    }
                });
            }
        });
    });

    return errors;
};