import {Grid} from '../types';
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
    TilePosition,
} from '../utils/graphTraversal.ts';
import {getHvPumpDirections} from '../utils/hvPumpHelpers.ts';
import {getNeighborPosition} from '../utils/valveVisualization.ts';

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
    'High vacuum pump must be under forevacuum before being able to activate';
const VALVE_MIXED_PRESSURE_MESSAGE =
    'Opening the valve causes unknown vacuum status (mixing vacuum states).';
const VALVE_AIR_VACUUM_MESSAGE =
    'Opening valve with large pressure difference could have sever consequences';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cloneGridForSimulation = (grid: Grid): Grid =>
    grid.map(r => r.map(t => ({...t, connections: {...t.connections}, state: {...t.state}})));

const isHvPumpForevacuumPreconditionError = (
    componentId: string | undefined,
    control: string,
    vacuum: string,
): boolean =>
    componentId === 'hv-pump' && control === 'on' && vacuum === VACUUM_STATES.AIR;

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

// ─── HV pump side traversal ───────────────────────────────────────────────────

const getHvPumpSideTiles = (
    grid: Grid,
    pumpRow: number,
    pumpCol: number,
    side: 'inlet' | 'outlet',
): TilePosition[] => {
    const tile = grid[pumpRow][pumpCol];
    const dirs = getHvPumpDirections(tile, grid, pumpRow, pumpCol);
    if (!dirs) return [];
    const dir = side === 'inlet' ? dirs.inlet : dirs.outlet;
    const pumpKey = createPositionKey(pumpRow, pumpCol);
    const {row: sideRow, col: sideCol} = getNeighborPosition(pumpRow, pumpCol, dir);
    return getConnectedTilesExcluding(grid, sideRow, sideCol, pumpKey, new Set(), 'pump');
};

/**
 * Applies high vacuum to the inlet side of an active HV pump.
 */
const applyHvPumpInletVacuum = (grid: Grid, pumpRow: number, pumpCol: number): void => {
    grid[pumpRow][pumpCol].state.vacuum = VACUUM_STATES.HIGH_VACUUM;
    const inletTiles = getHvPumpSideTiles(grid, pumpRow, pumpCol, 'inlet');
    applySafePumpVacuum(grid, inletTiles, 'hv-pump');
};

/**
 * For an inactive HV pump, propagates forevacuum/air across the boundary if one
 * side has an active pump producing a lower-than-vacuum state, or applies persistent
 * vacuum independently to each side.
 *
 * Rules:
 * - Each side persists its own vacuum independently (no cross-contamination).
 * - EXCEPT: if one side has an active pump producing forevacuum/air, that state
 *   CAN cross the boundary — the pump physically pushes gas through.
 *   e.g. fore-vacuum pump on outlet side creates forevacuum on both sides.
 * - HIGH_VACUUM never crosses the boundary in either direction.
 * - The pump tile itself displays the stronger of the two side states.
 */
const applyHvPumpPassiveVacuum = (grid: Grid, pumpRow: number, pumpCol: number): void => {
    const inletTiles = getHvPumpSideTiles(grid, pumpRow, pumpCol, 'inlet');
    const outletTiles = getHvPumpSideTiles(grid, pumpRow, pumpCol, 'outlet');

    // Determine what each side's active pump produces (if any)
    const inletActivePumpId = inletTiles.find(({row, col}) => {
        const t = grid[row][col];
        return isPump(t.component?.id) && t.state.control === 'on';
    });
    const outletActivePumpId = outletTiles.find(({row, col}) => {
        const t = grid[row][col];
        return isPump(t.component?.id) && t.state.control === 'on';
    });

    const inletPumpVacuum = inletActivePumpId
        ? grid[inletActivePumpId.row][inletActivePumpId.col].component!.id === 'fore-vacuum'
            ? VACUUM_STATES.FORE_VACUUM
            : VACUUM_STATES.HIGH_VACUUM
        : null;

    const outletPumpVacuum = outletActivePumpId
        ? grid[outletActivePumpId.row][outletActivePumpId.col].component!.id === 'fore-vacuum'
            ? VACUUM_STATES.FORE_VACUUM
            : VACUUM_STATES.HIGH_VACUUM
        : null;

    // Determine effective state for each side:
    // - If side has active pump → use pump's vacuum level
    // - If other side has active pump producing forevacuum/air → that can cross (physical gas flow)
    // - Otherwise → persist own strongest (capped at FORE_VACUUM since HV pump is off)

    const getEffectiveState = (
        ownTiles: TilePosition[],
        ownPumpVacuum: typeof VACUUM_STATES[keyof typeof VACUUM_STATES] | null,
        otherPumpVacuum: typeof VACUUM_STATES[keyof typeof VACUUM_STATES] | null,
    ): string => {
        // Own active pump takes priority
        if (ownPumpVacuum !== null) return ownPumpVacuum;

        // Other side's active fore-vacuum pump can push gas through
        if (
            otherPumpVacuum !== null &&
            otherPumpVacuum !== VACUUM_STATES.HIGH_VACUUM
        ) {
            return otherPumpVacuum;
        }

        // No active pump — persist own state, but cap at FORE_VACUUM.
        // HIGH_VACUUM cannot persist without an active HV pump.
        const persisted = ownTiles.reduce((strongest, {row, col}) => {
            const v = grid[row][col].state.vacuum;
            return VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]
                ? v : strongest;
        }, VACUUM_STATES.AIR as string);

        return persisted;
    };

    const inletState = getEffectiveState(inletTiles, inletPumpVacuum, outletPumpVacuum);
    const outletState = getEffectiveState(outletTiles, outletPumpVacuum, inletPumpVacuum);

    // Apply to each side
    inletTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = inletState as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
    });
    outletTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = outletState as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
    });

    // Pump tile displays the stronger of the two sides
    const pumpDisplay =
        VACUUM_PERSISTENCE_PRIORITY[inletState] >= VACUUM_PERSISTENCE_PRIORITY[outletState]
            ? inletState
            : outletState;
    grid[pumpRow][pumpCol].state.vacuum = pumpDisplay as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
};

const findActiveHvPumpPositions = (
    grid: Grid,
    invalidHvPumpKeys: Set<string>,
): TilePosition[] => {
    const positions: TilePosition[] = [];
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (
                isHvPump(tile.component?.id) &&
                tile.state.control === 'on' &&
                !invalidHvPumpKeys.has(createPositionKey(rowIndex, colIndex))
            ) {
                positions.push({row: rowIndex, col: colIndex});
            }
        }),
    );
    return positions;
};

const findInactiveHvPumpPositions = (grid: Grid): TilePosition[] => {
    const positions: TilePosition[] = [];
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (isHvPump(tile.component?.id) && tile.state.control === 'off') {
                positions.push({row: rowIndex, col: colIndex});
            }
        }),
    );
    return positions;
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

let lastAirVacuumBridgeValveKeys = new Set<string>();

// ─── Core recalculation ────────────────────────────────────────────────────────

const findInvalidHvPumpKeys = (grid: Grid): Set<string> => {
    const keys = new Set<string>();
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (
                isHvPumpForevacuumPreconditionError(
                    tile.component?.id,
                    tile.state.control,
                    tile.state.vacuum,
                )
            ) {
                keys.add(createPositionKey(rowIndex, colIndex));
            }
        }),
    );
    return keys;
};

const applyVacuumToSystem = (
    grid: Grid,
    tiles: TilePosition[],
    invalidHvPumpKeys: Set<string>,
): void => {
    if (hasOpenVentingValve(grid, tiles)) {
        if (hasActivePump(grid, tiles, invalidHvPumpKeys)) {
            applyUnsafeVacuum(grid, tiles);
        } else {
            applyVentingVacuum(grid, tiles);
        }
        return;
    }

    const firstActivePump = tiles.find(({row, col}) => {
        const t = grid[row][col];
        return (
            isPump(t.component?.id) &&
            t.state.control === 'on' &&
            !invalidHvPumpKeys.has(createPositionKey(row, col))
        );
    });

    if (firstActivePump) {
        const pumpComponentId = grid[firstActivePump.row][firstActivePump.col].component?.id;
        applySafePumpVacuum(grid, tiles, pumpComponentId);
        return;
    }

    applyPersistentVacuum(grid, tiles, invalidHvPumpKeys);
};

const resetEmptyTileVacuum = (grid: Grid): void => {
    grid.forEach(row =>
        row.forEach(tile => {
            if (!tile.component) tile.state.vacuum = VACUUM_STATES.AIR;
        }),
    );
};

export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGridForSimulation(grid);

    const mixedPressureValves = getMixedPressureBridgeValvePositions(grid);
    const airVacuumValves = getAirVacuumBridgeValvePositions(grid);

    lastAirVacuumBridgeValveKeys = new Set(
        airVacuumValves.map(({row, col}) => createPositionKey(row, col)),
    );

    const invalidHvPumpKeys = findInvalidHvPumpKeys(grid);

    // HV pumps are always barriers, so each side is its own system.
    const systems = findConnectedSystems(newGrid, 'pump');

    for (const tiles of systems.values()) {
        applyVacuumToSystem(newGrid, tiles, invalidHvPumpKeys);
    }

    // Active HV pump: apply high vacuum to pump tile and inlet side.
    const activeHvPumps = findActiveHvPumpPositions(newGrid, invalidHvPumpKeys);
    for (const {row, col} of activeHvPumps) {
        applyHvPumpInletVacuum(newGrid, row, col);
    }

    // Inactive HV pump: resolve each side independently, allow forevacuum/air
    // to pass through but never allow high vacuum to cross the boundary.
    const inactiveHvPumps = findInactiveHvPumpPositions(newGrid);
    for (const {row, col} of inactiveHvPumps) {
        applyHvPumpPassiveVacuum(newGrid, row, col);
    }

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);

    return newGrid;
};

// ─── Public control actions ────────────────────────────────────────────────────

export const activatePump = (grid: Grid, row: number, col: number): SimulationResult => {
    if (!isPump(grid[row][col].component?.id)) return {updatedGrid: grid, errors: []};
    const newGrid = cloneGridForSimulation(grid);
    newGrid[row][col].state.control = 'on';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const deactivatePump = (grid: Grid, row: number, col: number): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);
    newGrid[row][col].state.control = 'off';

    if (isPumpingStand(newGrid[row][col].component?.id)) {
        const connectedTiles = getConnectedTiles(newGrid, row, col, new Set(), 'pump');
        applyVentingVacuum(newGrid, connectedTiles);
    }

    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const openVentingValve = (grid: Grid, row: number, col: number): SimulationResult => {
    if (!isVentingValve(grid[row][col].component?.id)) return {updatedGrid: grid, errors: []};
    const newGrid = cloneGridForSimulation(grid);
    newGrid[row][col].state.control = 'open';
    return {updatedGrid: recalculateSimulationState(newGrid), errors: []};
};

export const closeVentingValve = (grid: Grid, row: number, col: number): SimulationResult => {
    const newGrid = cloneGridForSimulation(grid);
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

    if (isPump(tile.component.id) && tile.state.control === 'on') {
        if (
            isHvPumpForevacuumPreconditionError(
                tile.component.id, tile.state.control, tile.state.vacuum,
            )
        ) {
            return [lastControlChange];
        }
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump',
        );
        return hasOpenVentingValve(grid, connected) ? [lastControlChange] : [];
    }

    if (isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'vent',
        );
        return hasActivePump(grid, connected) ? [lastControlChange] : [];
    }

    if (isValve(tile.component.id) && !isVentingValve(tile.component.id) && tile.state.control === 'open') {
        const key = createPositionKey(lastControlChange.row, lastControlChange.col);
        return (
            isBridgeValveHazard(grid, lastControlChange.row, lastControlChange.col) ||
            isUnknownPressureBridgeValve(grid, lastControlChange.row, lastControlChange.col) ||
            lastAirVacuumBridgeValveKeys.has(key)
        )
            ? [lastControlChange]
            : [];
    }

    return [];
};

// ─── Grid validation ──────────────────────────────────────────────────────────

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];

    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (
                isHvPumpForevacuumPreconditionError(
                    tile.component?.id, tile.state.control, tile.state.vacuum,
                )
            ) {
                errors.push({
                    row: rowIndex,
                    col: colIndex,
                    message: HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE,
                    severity: 'error',
                });
            }
        }),
    );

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

    // Pump-damage for active HV pumps: check inlet side separately.
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;

            const dirs = getHvPumpDirections(tile, grid, rowIndex, colIndex);
            if (!dirs) return;
            const pumpKey = createPositionKey(rowIndex, colIndex);
            const {row: inletRow, col: inletCol} = getNeighborPosition(rowIndex, colIndex, dirs.inlet);
            const inletTiles = getConnectedTilesExcluding(grid, inletRow, inletCol, pumpKey, new Set(), 'pump');

            if (hasOpenVentingValve(grid, inletTiles)) {
                errors.push({
                    row: rowIndex,
                    col: colIndex,
                    message: PUMP_DAMAGE_MESSAGE,
                    severity: 'error',
                });
            }
        }),
    );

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

    lastAirVacuumBridgeValveKeys.forEach(key => {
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

    return errors;
};