import {Grid, TilePosition} from '../types';
import {cloneGrid} from '../utils/gridHelpers';
import {
    applySafePumpVacuum,
    applyUnsafeVacuum,
    applyVentingVacuum,
    VACUUM_STATES,
} from './simulation/vacuumPolicy';
import {isHvPump, isPump, isPumpingStand, isValve, isVentingValve} from '../utils/componentMetadata';
import {
    createPositionKey,
    createTileKey,
    findConnectedSystems,
    getConnectedNeighbors,
    getConnectedTiles,
    getConnectedTilesExcluding,
} from '../utils/graphTraversal';
import {getHvPumpDirections} from '../utils/hvPumpHelpers';
import {getNeighborPosition} from '../utils/direction';


export interface SimulationError {
    row: number;
    col: number;
    message: string;
    severity: 'warning' | 'error';
}

export interface SimulationResult {
    updatedGrid: Grid;
    errors: SimulationError[];
}

const PUMP_DAMAGE_MESSAGE = 'Pump may be damaged while running with opened venting valve';
const HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE =
    'High vacuum pump requires forevacuum on the inlet side before activation';
const VALVE_MIXED_PRESSURE_MESSAGE =
    'Opening the valve causes unknown vacuum status (mixing vacuum states).';
const VALVE_AIR_VACUUM_MESSAGE =
    'Opening valve with large pressure difference could have sever consequences';

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const hasOpenVentingValve = (
    grid: Grid,
    tiles: TilePosition[],
): boolean =>
    tiles.some(({row, col}) => {
        const tile = grid[row][col];
        return isVentingValve(tile.component?.id) && tile.state.control === 'open';
    });

export const hasActivePump = (
    grid: Grid,
    tiles: TilePosition[],
    excludedKeys: Set<string> = new Set(),
): boolean =>
    tiles.some(({row, col}) => {
        const tile = grid[row][col];
        return (
            isPump(tile.component?.id) &&
            tile.state.control === 'on' &&
            !excludedKeys.has(createPositionKey(row, col))
        );
    });

// ─── Persistent vacuum ─────────────────────────────────────────────────────────

const VACUUM_PERSISTENCE_PRIORITY: Record<string, number> = {
    [VACUUM_STATES.AIR]: 0,
    [VACUUM_STATES.FORE_VACUUM]: 1,
    [VACUUM_STATES.HIGH_VACUUM]: 2,
    [VACUUM_STATES.Undefined]: 3,
};

const applyPersistentVacuum = (
    grid: Grid,
    tiles: TilePosition[],
    ignoredKeys: Set<string> = new Set(),
): void => {
    let strongest = VACUUM_STATES.AIR as string;

    for (const {row, col} of tiles) {
        if (ignoredKeys.has(createPositionKey(row, col))) continue;
        const v = grid[row][col].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
            strongest = v;
        }
    }

    for (const {row, col} of tiles) {
        grid[row][col].state.vacuum = strongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
    }
};

// ─── Bridge-valve hazard detection ────────────────────────────────────────────

const isBridgeValveHazard = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return false;
    }

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return false;

    const componentVisited = new Set<string>();
    const sideStates: {hasPump: boolean; hasOpenVent: boolean}[] = [];

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump',
        );
        if (sideTiles.length === 0) continue;

        sideStates.push({
            hasPump: hasActivePump(grid, sideTiles),
            hasOpenVent: hasOpenVentingValve(grid, sideTiles),
        });
    }

    if (sideStates.length < 2) return false;
    return sideStates.some(s => s.hasPump) && sideStates.some(s => s.hasOpenVent);
};

const isMixedPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return false;
    }

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    if (connected.length === 0 || hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected)) {
        return false;
    }

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return false;

    const componentVisited = new Set<string>();
    const sideVacuumStates = new Set<string>();

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump',
        );
        if (sideTiles.length === 0) continue;

        const sideState = sideTiles
            .map(({row: r, col: c}) => grid[r][c].state.vacuum)
            .reduce((strongest, current) =>
                VACUUM_PERSISTENCE_PRIORITY[current] > VACUUM_PERSISTENCE_PRIORITY[strongest]
                    ? current
                    : strongest, VACUUM_STATES.AIR);

        sideVacuumStates.add(sideState);
    }

    if (sideVacuumStates.size < 2) return false;
    return sideVacuumStates.has(VACUUM_STATES.AIR);
};

const getMixedPressureBridgeValvePositions = (grid: Grid): TilePosition[] => {
    const valves: TilePosition[] = [];
    grid.forEach((row, rowIndex) =>
        row.forEach((_, colIndex) => {
            if (isMixedPressureBridgeValve(grid, rowIndex, colIndex)) {
                valves.push({row: rowIndex, col: colIndex});
            }
        }),
    );
    return valves;
};

const isLatchedMixedPressureValve = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return false;
    }

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    if (connected.length === 0 || hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected)) return false;
    return connected.some(({row: r, col: c}) => grid[r][c].state.vacuum === VACUUM_STATES.Undefined);
};

const isUnknownPressureBridgeValve = (grid: Grid, row: number, col: number): boolean =>
    isMixedPressureBridgeValve(grid, row, col) || isLatchedMixedPressureValve(grid, row, col);

const isAirVacuumBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return false;
    }

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return false;

    const componentVisited = new Set<string>();
    const sideVacuumStates: string[] = [];

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump',
        );
        if (sideTiles.length === 0) continue;

        const sideState = sideTiles
            .map(({row: r, col: c}) => grid[r][c].state.vacuum)
            .reduce((strongest, current) =>
                VACUUM_PERSISTENCE_PRIORITY[current] > VACUUM_PERSISTENCE_PRIORITY[strongest]
                    ? current
                    : strongest, VACUUM_STATES.AIR);

        sideVacuumStates.push(sideState);
    }

    if (sideVacuumStates.length < 2) return false;
    return (
        sideVacuumStates.some(s => s === VACUUM_STATES.AIR) &&
        sideVacuumStates.some(s => s === VACUUM_STATES.HIGH_VACUUM)
    );
};

const getAirVacuumBridgeValvePositions = (grid: Grid): TilePosition[] => {
    const valves: TilePosition[] = [];
    grid.forEach((row, rowIndex) =>
        row.forEach((_, colIndex) => {
            if (isAirVacuumBridgeValve(grid, rowIndex, colIndex)) {
                valves.push({row: rowIndex, col: colIndex});
            }
        }),
    );
    return valves;
};

const applyMixedPressureBridgeVacuum = (grid: Grid, valves: TilePosition[]): void => {
    valves.forEach(({row, col}) => {
        const affectedTiles = getConnectedTiles(grid, row, col, new Set(), 'pump');
        applyUnsafeVacuum(grid, affectedTiles);
    });
};

// ─── HV pump inlet check (for warning only) ──────────────────────────────────

/**
 * Returns true if the inlet side of the HV pump has sufficient vacuum
 * (FORE_VACUUM or HIGH_VACUUM). Used for the informational warning only —
 * does not block activation.
 */
const hvPumpInletHasForevacuum = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row][col];
    const dirs = getHvPumpDirections(tile, grid, row, col);
    if (!dirs) return false;
    const pumpKey = createPositionKey(row, col);
    const {row: inletRow, col: inletCol} = getNeighborPosition(row, col, dirs.inlet);
    const inletTiles = getConnectedTilesExcluding(grid, inletRow, inletCol, pumpKey, new Set(), 'pump');
    return inletTiles.some(({row: r, col: c}) => {
        const vacuum = grid[r][c].state.vacuum;
        return vacuum === VACUUM_STATES.FORE_VACUUM || vacuum === VACUUM_STATES.HIGH_VACUUM;
    });
};

// ─── Core system vacuum application ──────────────────────────────────────────

const applyVacuumToSystem = (
    grid: Grid,
    tiles: TilePosition[],
): void => {
    if (hasOpenVentingValve(grid, tiles)) {
        if (hasActivePump(grid, tiles)) {
            applyUnsafeVacuum(grid, tiles);
        } else {
            applyVentingVacuum(grid, tiles);
        }
        return;
    }

    const firstActivePump = tiles.find(({row, col}) => {
        const t = grid[row][col];
        if (!isPump(t.component?.id) || t.state.control !== 'on') return false;
        return !(isHvPump(t.component?.id) && !hvPumpInletHasForevacuum(grid, row, col));
    });

    if (firstActivePump) {
        const pumpComponentId = grid[firstActivePump.row][firstActivePump.col].component?.id;
        applySafePumpVacuum(grid, tiles, pumpComponentId);
        return;
    }

    applyPersistentVacuum(grid, tiles);
};

const resetEmptyTileVacuum = (grid: Grid): void => {
    grid.forEach(row =>
        row.forEach(tile => {
            if (!tile.component) tile.state.vacuum = VACUUM_STATES.AIR;
        }),
    );
};

/**
 * Recalculates all vacuum states across the grid.
 *
 * Returns an object with the updated grid and the set of air-vacuum bridge
 * valve keys detected during this pass. The caller (validateGrid) should pass
 * the bridge valve keys back into validation — this avoids hidden module-level
 * mutable state.
 */
export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGrid(grid);

    const mixedPressureValves = getMixedPressureBridgeValvePositions(grid);
    const airVacuumValves = getAirVacuumBridgeValvePositions(grid);

    // Store on the function for validateGrid to read (see _lastAirVacuumBridgeValveKeys below)
    recalculateSimulationState._lastAirVacuumBridgeValveKeys = new Set(
        airVacuumValves.map(({row, col}) => createPositionKey(row, col)),
    );

    // Pass 1: apply vacuum from all non-HV pumps (and HV pumps whose inlet
    // already has sufficient vacuum).
    const systems = findConnectedSystems(newGrid, 'pump');

    for (const tiles of systems.values()) {
        applyVacuumToSystem(newGrid, tiles);
    }

    // Pass 2: re-check every active HV pump now that fore-vacuum has propagated.
    newGrid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
            if (!hvPumpInletHasForevacuum(newGrid, rowIndex, colIndex)) return;

            const connectedTiles = getConnectedTiles(newGrid, rowIndex, colIndex, new Set(), 'pump');
            applySafePumpVacuum(newGrid, connectedTiles, tile.component!.id);
        }),
    );

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);

    return newGrid;
};

// Attached property to communicate bridge valve keys to validateGrid
// without module-level mutable state leaking into the module scope.
recalculateSimulationState._lastAirVacuumBridgeValveKeys = new Set<string>();


// ─── Public control actions ────────────────────────────────────────────────────

export const activatePump = (grid: Grid, row: number, col: number): SimulationResult => {
    if (!isPump(grid[row][col].component?.id)) return {updatedGrid: grid, errors: []};
    const newGrid = cloneGrid(grid);
    newGrid[row][col].state.control = 'on';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const deactivatePump = (grid: Grid, row: number, col: number): SimulationResult => {
    const newGrid = cloneGrid(grid);
    newGrid[row][col].state.control = 'off';

    if (isPumpingStand(newGrid[row][col].component?.id)) {
        const connectedTiles = getConnectedTiles(newGrid, row, col, new Set(), 'pump');
        applyVentingVacuum(newGrid, connectedTiles);
    }

    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const openVentingValve = (grid: Grid, row: number, col: number): SimulationResult => {
    if (!isVentingValve(grid[row][col].component?.id)) return {updatedGrid: grid, errors: []};
    const newGrid = cloneGrid(grid);
    newGrid[row][col].state.control = 'open';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const closeVentingValve = (grid: Grid, row: number, col: number): SimulationResult => {
    const newGrid = cloneGrid(grid);
    newGrid[row][col].state.control = 'closed';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

// ─── Flicker detection ────────────────────────────────────────────────────────

export const getControlFlickerTiles = (
    grid: Grid,
    lastControlChange: TilePosition | null,
): TilePosition[] => {
    if (!lastControlChange) return [];

    const tile = grid[lastControlChange.row]?.[lastControlChange.col];
    if (!tile?.component) return [];

    // Non-HV pump running with open venting valve in same system
    if (isPump(tile.component.id) && !isHvPump(tile.component.id) && tile.state.control === 'on') {
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump',
        );
        return hasOpenVentingValve(grid, connected) ? [lastControlChange] : [];
    }

    // Venting valve opened while an active pump is in the system
    if (isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'vent',
        );
        return hasActivePump(grid, connected) ? [lastControlChange] : [];
    }

    // Regular valve opened creating a bridge hazard or mixed pressure
    if (isValve(tile.component.id) && !isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const key = createPositionKey(lastControlChange.row, lastControlChange.col);
        return (
            isBridgeValveHazard(grid, lastControlChange.row, lastControlChange.col) ||
            isUnknownPressureBridgeValve(grid, lastControlChange.row, lastControlChange.col) ||
            recalculateSimulationState._lastAirVacuumBridgeValveKeys.has(key)
        )
            ? [lastControlChange]
            : [];
    }

    // HV pump: flicker if missing forevacuum on inlet, OR if venting valve is open
    if (isHvPump(tile.component.id) && tile.state.control === 'on') {
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump',
        );
        const ventingHazard = hasOpenVentingValve(grid, connected);
        const prereqMissing = !hvPumpInletHasForevacuum(grid, lastControlChange.row, lastControlChange.col);
        return (ventingHazard || prereqMissing) ? [lastControlChange] : [];
    }

    return [];
};

// ─── Grid validation ──────────────────────────────────────────────────────────

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];

    // Pump-damage: active pumps with open venting valves in the same system
    const systems = findConnectedSystems(grid, 'pump');
    for (const tiles of systems.values()) {
        if (!hasOpenVentingValve(grid, tiles) || !hasActivePump(grid, tiles)) continue;
        for (const {row, col} of tiles) {
            const tile = grid[row][col];
            if (isPump(tile.component?.id) && tile.state.control === 'on') {
                errors.push({row, col, message: PUMP_DAMAGE_MESSAGE, severity: 'error'});
            }
        }
    }

    grid.forEach((row, rowIndex) =>
        row.forEach((_, colIndex) => {
            if (!isUnknownPressureBridgeValve(grid, rowIndex, colIndex)) return;
            errors.push({
                row: rowIndex,
                col: colIndex,
                message: VALVE_MIXED_PRESSURE_MESSAGE,
                severity: 'warning',
            });
        }),
    );

    // Use the bridge valve keys computed during the last recalculation
    const airVacuumKeys = recalculateSimulationState._lastAirVacuumBridgeValveKeys;
    airVacuumKeys.forEach(key => {
        const [row, col] = key.split(',').map(Number);
        const tile = grid[row]?.[col];
        if (!tile?.component) return;
        errors.push({
            row,
            col,
            message: VALVE_AIR_VACUUM_MESSAGE,
            severity: 'error',
        });
    });

    // HV pump running without forevacuum on inlet side
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id)) return;
            if (tile.state.control !== 'on') return;
            if (hvPumpInletHasForevacuum(grid, rowIndex, colIndex)) return;
            errors.push({
                row: rowIndex,
                col: colIndex,
                message: HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE,
                severity: 'warning',
            });
        }),
    );

    return errors;
};