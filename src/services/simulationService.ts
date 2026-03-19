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
const HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE = 'High vacuum pump must be under forevacuum before being able to activate';

type TilePosition = { row: number; col: number };
type FlowMode = 'pump' | 'vent';
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

const VACUUM_PERSISTENCE_PRIORITY: Record<(typeof VACUUM_STATES)[keyof typeof VACUUM_STATES], number> = {
    [VACUUM_STATES.AIR]: 0,
    [VACUUM_STATES.FORE_VACUUM]: 1,
    [VACUUM_STATES.HIGH_VACUUM]: 2,
    [VACUUM_STATES.Undefined]: 3
};

const getPersistentSystemVacuum = (
    grid: Grid,
    connectedTiles: TilePosition[],
    ignoredTileKeys: Set<string> = new Set()
): (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES] => {
    let strongestState: (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES] = VACUUM_STATES.AIR;

    connectedTiles.forEach(({row, col}) => {
        if (ignoredTileKeys.has(createPositionKey(row, col))) {
            return;
        }
        const vacuumState = grid[row][col].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[vacuumState] > VACUUM_PERSISTENCE_PRIORITY[strongestState]) {
            strongestState = vacuumState;
        }
    });

    return strongestState;
};

const applyPersistentVacuum = (
    grid: Grid,
    connectedTiles: TilePosition[],
    ignoredTileKeys: Set<string> = new Set()
) => {
    const persistentState = getPersistentSystemVacuum(grid, connectedTiles, ignoredTileKeys);
    connectedTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = persistentState;
    });
};

const DIRECTION_MAP: Record<Direction, { rowOffset: number; colOffset: number; opposite: Direction }> = {
    UP: {rowOffset: -1, colOffset: 0, opposite: 'DOWN'},
    DOWN: {rowOffset: 1, colOffset: 0, opposite: 'UP'},
    LEFT: {rowOffset: 0, colOffset: -1, opposite: 'RIGHT'},
    RIGHT: {rowOffset: 0, colOffset: 1, opposite: 'LEFT'}
};

const createTileKey = ({row, col}: TilePosition): string => `${row},${col}`;

const createPositionKey = (row: number, col: number): string => `${row},${col}`;

const isHvPumpForevacuumPreconditionError = (componentId: string | undefined, control: string, vacuum: string): boolean => (
    componentId === 'hv-pump' &&
    control === 'on' &&
    vacuum === VACUUM_STATES.AIR
);

const getConnectedNeighbors = (grid: Grid, row: number, col: number): TilePosition[] => {
    const tile = grid[row]?.[col];

    if (!tile?.component) {
        return [];
    }

    return (Object.keys(DIRECTION_MAP) as Direction[])
        .filter((direction) => tile.connections[direction])
        .map((direction) => {
            const {rowOffset, colOffset, opposite} = DIRECTION_MAP[direction];
            const neighborRow = row + rowOffset;
            const neighborCol = col + colOffset;
            const neighborTile = grid[neighborRow]?.[neighborCol];

            if (!neighborTile?.component || !neighborTile.connections[opposite]) {
                return null;
            }

            return {row: neighborRow, col: neighborCol};
        })
        .filter((neighbor): neighbor is TilePosition => Boolean(neighbor));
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

const getConnectedTilesExcluding = (
    grid: Grid,
    startRow: number,
    startCol: number,
    blockedKey: string,
    visited: Set<string> = new Set(),
    mode: FlowMode = 'pump'
): TilePosition[] => {
    const key = `${startRow},${startCol}`;

    if (key === blockedKey || visited.has(key)) {
        return [];
    }

    visited.add(key);

    if (!isTilePassable(grid, startRow, startCol, mode)) {
        return [];
    }

    const tile = grid[startRow][startCol];
    const connected: TilePosition[] = [{row: startRow, col: startCol}];

    (Object.keys(DIRECTION_MAP) as Direction[]).forEach((direction) => {
        const {rowOffset, colOffset, opposite} = DIRECTION_MAP[direction];
        const nextRow = startRow + rowOffset;
        const nextCol = startCol + colOffset;

        if (!tile.connections[direction]) {
            return;
        }

        const nextTile = grid[nextRow]?.[nextCol];

        if (!nextTile?.connections[opposite] || !isTilePassable(grid, nextRow, nextCol, mode)) {
            return;
        }

        connected.push(...getConnectedTilesExcluding(grid, nextRow, nextCol, blockedKey, visited, mode));
    });

    return connected;
};

const isBridgeValveHazard = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];

    if (!tile?.component || !isValve(tile.component.id) || isVentingValve(tile.component.id) || tile.state.control !== 'open') {
        return false;
    }

    const blockedKey = `${row},${col}`;
    const neighbors = getConnectedNeighbors(grid, row, col);

    if (neighbors.length < 2) {
        return false;
    }

    const componentVisited = new Set<string>();
    const sideStates: { hasPump: boolean; hasOpenVent: boolean }[] = [];

    neighbors.forEach((neighbor) => {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey) || !isTilePassable(grid, neighbor.row, neighbor.col, 'pump')) {
            return;
        }

        const sideTiles = getConnectedTilesExcluding(grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump');

        if (sideTiles.length === 0) {
            return;
        }

        sideStates.push({
            hasPump: hasActivePump(grid, sideTiles),
            hasOpenVent: hasOpenVentingValve(grid, sideTiles)
        });
    });

    if (sideStates.length < 2) {
        return false;
    }

    return sideStates.some((state) => state.hasPump) && sideStates.some((state) => state.hasOpenVent);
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
    connectedTiles: { row: number; col: number }[],
    excludedPumpKeys: Set<string> = new Set()
): boolean => connectedTiles.some(({row, col}) => {
    const tile = grid[row][col];
    return isPump(tile.component?.id) && tile.state.control === 'on' && !excludedPumpKeys.has(createPositionKey(row, col));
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

    const invalidHvPumpKeys = new Set<string>();

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (
                isHvPumpForevacuumPreconditionError(
                    tile.component?.id,
                    tile.state.control,
                    tile.state.vacuum
                )
            ) {
                invalidHvPumpKeys.add(createPositionKey(rowIndex, colIndex));
            }
        });
    });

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
                if (hasActivePump(newGrid, connectedTiles, invalidHvPumpKeys)) {
                    applyUnsafeVacuum(newGrid, connectedTiles);
                    return;
                }

                applyVentingVacuum(newGrid, connectedTiles);
                return;
            }

            const firstActivePump = connectedTiles.find(({row: r, col: c}) => {
                const connectedTile = newGrid[r][c];
                return (
                    isPump(connectedTile.component?.id) &&
                    connectedTile.state.control === 'on' &&
                    !invalidHvPumpKeys.has(createPositionKey(r, c))
                );
            });

            if (firstActivePump) {
                const pumpTile = newGrid[firstActivePump.row][firstActivePump.col];
                applySafePumpVacuum(newGrid, connectedTiles, pumpTile.component?.id);
                return;
            }

            applyPersistentVacuum(newGrid, connectedTiles, invalidHvPumpKeys);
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
        if (isHvPumpForevacuumPreconditionError(tile.component.id, tile.state.control, tile.state.vacuum)) {
            return [lastControlChange];
        }
        const connectedTiles = getConnectedTiles(grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump');
        return hasOpenVentingValve(grid, connectedTiles) ? [lastControlChange] : [];
    }

    if (isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const connectedTiles = getConnectedTiles(grid, lastControlChange.row, lastControlChange.col, new Set(), 'vent');
        return hasActivePump(grid, connectedTiles) ? [lastControlChange] : [];
    }

    if (isValve(tile.component.id) && !isVentingValve(tile.component.id) && tile.state.control === 'open') {
        return isBridgeValveHazard(grid, lastControlChange.row, lastControlChange.col) ? [lastControlChange] : [];
    }

    return [];
};

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (
                isHvPumpForevacuumPreconditionError(
                    tile.component?.id,
                    tile.state.control,
                    tile.state.vacuum
                )
            ) {
                errors.push({
                    row: rowIndex,
                    col: colIndex,
                    message: HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE
                });
            }
        });
    });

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