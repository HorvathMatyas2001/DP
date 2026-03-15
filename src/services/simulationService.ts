import {Grid} from '../types';
import {
    applySafePumpVacuum,
    applyUnsafeVacuum,
    applyVentingVacuum,
    VACUUM_STATES
} from './simulation/vacuumPolicy';
import {isPump, isValve, isVentingValve} from '../utils/componentMetadata';

export interface SimulationError {
    row: number;
    col: number;
    message: string;
}

export interface SimulationResult {
    updatedGrid: Grid;
    errors: SimulationError[];
}

const PUMP_DAMAGE_MESSAGE = 'Pump may be damaged while running with opened venting valve';
type TilePosition = { row: number; col: number };

type FlowMode = 'pump' | 'vent';

const VACUUM_PERSISTENCE_PRIORITY: Record<(typeof VACUUM_STATES)[keyof typeof VACUUM_STATES], number> = {
    [VACUUM_STATES.AIR]: 0,
    [VACUUM_STATES.FORE_VACUUM]: 1,
    [VACUUM_STATES.HIGH_VACUUM]: 2,
    [VACUUM_STATES.Undefined]: 3
};

const getPersistentSystemVacuum = (grid: Grid, connectedTiles: TilePosition[]): (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES] => {
    let strongestState: (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES] = VACUUM_STATES.AIR;

    connectedTiles.forEach(({row, col}) => {
        const vacuumState = grid[row][col].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[vacuumState] > VACUUM_PERSISTENCE_PRIORITY[strongestState]) {
            strongestState = vacuumState;
        }
    });

    return strongestState;
};

const applyPersistentVacuum = (grid: Grid, connectedTiles: TilePosition[]) => {
    const persistentState = getPersistentSystemVacuum(grid, connectedTiles);

    connectedTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = persistentState;
    });
};


const cloneGridForSimulation = (grid: Grid): Grid => grid.map(r => r.map(t => ({
    ...t,
    connections: {...t.connections},
    state: {...t.state}
})));

const isTilePassable = (grid: Grid, row: number, col: number, mode: FlowMode): boolean => {
    const tile = grid[row]?.[col];

    if (!tile?.component) {
        return false;
    }

    if (!isValve(tile.component.id)) {
        return true;
    }

    if (isVentingValve(tile.component.id)) {
        if (mode === 'pump') {
            return true;
        }
        return tile.state.control === 'open';
    }

    return tile.state.control === 'open';
};

/**
 * Get all connected tiles starting from a specific position
 */
const getConnectedTiles = (
    grid: Grid,
    startRow: number,
    startCol: number,
    visited: Set<string> = new Set(),
    mode: FlowMode = 'pump'
): TilePosition[] => {
    const key = `${startRow},${startCol}`;

    if (visited.has(key)) return [];
    visited.add(key);

    if (!isTilePassable(grid, startRow, startCol, mode)) return [];
    const tile = grid[startRow][startCol];

    const connected: TilePosition[] = [{row: startRow, col: startCol}];

    // Check all four directions
    if (tile.connections.UP && startRow > 0) {
        const upTile = grid[startRow - 1][startCol];
        if (upTile.connections.DOWN && isTilePassable(grid, startRow - 1, startCol, mode)) {
            connected.push(...getConnectedTiles(grid, startRow - 1, startCol, visited, mode));
        }
    }

    if (tile.connections.DOWN && startRow < grid.length - 1) {
        const downTile = grid[startRow + 1][startCol];
        if (downTile.connections.UP && isTilePassable(grid, startRow + 1, startCol, mode)) {
            connected.push(...getConnectedTiles(grid, startRow + 1, startCol, visited, mode));
        }
    }

    if (tile.connections.LEFT && startCol > 0) {
        const leftTile = grid[startRow][startCol - 1];
        if (leftTile.connections.RIGHT && isTilePassable(grid, startRow, startCol - 1, mode)) {
            connected.push(...getConnectedTiles(grid, startRow, startCol - 1, visited, mode));
        }
    }

    if (tile.connections.RIGHT && startCol < grid[0].length - 1) {
        const rightTile = grid[startRow][startCol + 1];
        if (rightTile.connections.LEFT && isTilePassable(grid, startRow, startCol + 1, mode)) {
            connected.push(...getConnectedTiles(grid, startRow, startCol + 1, visited, mode));
        }
    }
    return connected;
};

const hasOpenVentingValve = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): boolean => connectedTiles.some(({row, col}) => {
    const tile = grid[row][col];
    return isVentingValve(tile.component?.id) && tile.state.control === 'open';
});

const hasActivePump = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): boolean => connectedTiles.some(({row, col}) => {
    const tile = grid[row][col];
    return isPump(tile.component?.id) && tile.state.control === 'on';
});

export const activatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);

    const tile = newGrid[row][col];

    if (!isPump(tile.component?.id)) {
        return {updatedGrid: grid, errors: []};
    }

    newGrid[row][col].state.control = 'on';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const deactivatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);

    newGrid[row][col].state.control = 'off';

    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const openVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);

    const tile = newGrid[row][col];

    if (!isVentingValve(tile.component?.id)) {
        return {updatedGrid: grid, errors: []};
    }

    newGrid[row][col].state.control = 'open';

    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const closeVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);

    newGrid[row][col].state.control = 'closed';

    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGridForSimulation(grid);
    const visitedSystems = new Set<string>();

    newGrid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (!tile.component) {
                return;
            }

            const key = `${rowIndex},${colIndex}`;
            if (visitedSystems.has(key)) {
                return;
            }

            const connectedTiles = getConnectedTiles(newGrid, rowIndex, colIndex, new Set(), 'pump');
            if (connectedTiles.length === 0) {
                return;
            }

            connectedTiles.forEach(({row: r, col: c}) => visitedSystems.add(`${r},${c}`));

            if (hasOpenVentingValve(newGrid, connectedTiles)) {
                if (hasActivePump(newGrid, connectedTiles)) {
                    applyUnsafeVacuum(newGrid, connectedTiles);
                    return;
                }

                applyVentingVacuum(newGrid, connectedTiles);
                return;
            }

            const firstActivePump = connectedTiles.find(({row: r, col: c}) => {
                const connectedTile = newGrid[r][c];
                return isPump(connectedTile.component?.id) && connectedTile.state.control === 'on';
            });

            if (firstActivePump) {
                const pumpTile = newGrid[firstActivePump.row][firstActivePump.col];
                applySafePumpVacuum(newGrid, connectedTiles, pumpTile.component?.id);
                return;
            }

            applyPersistentVacuum(newGrid, connectedTiles);
        });
    });

    newGrid.forEach(row => row.forEach(tile => {
        if (!tile.component) {
            tile.state.vacuum = VACUUM_STATES.AIR;
        }
    }));

    return newGrid;
};

export const getControlFlickerTiles = (grid: Grid, lastControlChange: TilePosition | null): TilePosition[] => {
    if (!lastControlChange) {
        return [];
    }

    const tile = grid[lastControlChange.row]?.[lastControlChange.col];

    if (!tile?.component) {
        return [];
    }

    if (isPump(tile.component.id) && tile.state.control === 'on') {
        const connectedTiles = getConnectedTiles(grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump');
        return hasOpenVentingValve(grid, connectedTiles) ? [lastControlChange] : [];
    }

    if (isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const connectedTiles = getConnectedTiles(grid, lastControlChange.row, lastControlChange.col, new Set(), 'vent');
        return hasActivePump(grid, connectedTiles) ? [lastControlChange] : [];
    }

    return [];
};

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];
    const visitedSystems = new Set<string>();

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;

            const key = `${rowIndex},${colIndex}`;
            if (visitedSystems.has(key)) return;

            const connectedTiles = getConnectedTiles(grid, rowIndex, colIndex, new Set(), 'pump');
            connectedTiles.forEach(({row: r, col: c}) => visitedSystems.add(`${r},${c}`));

            if (hasOpenVentingValve(grid, connectedTiles) && hasActivePump(grid, connectedTiles)) {
                connectedTiles.forEach(({row: r, col: c}) => {
                    const connectedTile = grid[r][c];
                    if (isPump(connectedTile.component?.id) && connectedTile.state.control === 'on') {
                        errors.push({row: r, col: c, message: PUMP_DAMAGE_MESSAGE});
                    }
                });
            }
        });
    });

    return errors;
};