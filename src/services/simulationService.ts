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
import {populateVacuumSides} from './simulation/populateVacuumSides';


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

/**
 * Finds the strongest vacuum among the given tiles, respecting the persistence
 * priority order: AIR < FORE_VACUUM < HIGH_VACUUM < Undefined.
 */
const findStrongestVacuum = (
    grid: Grid,
    tiles: TilePosition[],
    ignoredKeys: Set<string>,
): string => {
    let strongest = VACUUM_STATES.AIR as string;
    for (const {row, col} of tiles) {
        if (ignoredKeys.has(createPositionKey(row, col))) continue;
        const v = grid[row][col].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
            strongest = v;
        }
    }
    return strongest;
};

/**
 * When no active pump is running in a system, the vacuum level persists
 * at the strongest level present. All vacuum states (including HIGH_VACUUM)
 * persist — just like FORE_VACUUM does.
 *
 * However, HIGH_VACUUM must never cross from one side of an HV pump to the
 * other. If the system contains an HV pump, we resolve each side of the pump
 * independently: the inlet side persists its own strongest vacuum, and the
 * outlet side persists its own strongest vacuum.
 */
const applyPersistentVacuum = (
    grid: Grid,
    tiles: TilePosition[],
    ignoredKeys: Set<string> = new Set(),
): void => {
    // Find all HV pumps in this system (on or off — both act as barriers
    // for HIGH_VACUUM persistence).
    const hvPumpsInSystem = tiles.filter(({row, col}) =>
        isHvPump(grid[row][col].component?.id),
    );

    // Fast path: no HV pumps in the system — simple persistence as before.
    if (hvPumpsInSystem.length === 0) {
        const strongest = findStrongestVacuum(grid, tiles, ignoredKeys);
        for (const {row, col} of tiles) {
            grid[row][col].state.vacuum = strongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
        }
        return;
    }

    // Slow path: HV pumps present — resolve each side independently.
    const hvPumpKeys = new Set(
        hvPumpsInSystem.map(({row, col}) => createPositionKey(row, col)),
    );

    // Track which tiles have already been assigned a vacuum level.
    const assigned = new Set<string>();

    for (const {row: pRow, col: pCol} of hvPumpsInSystem) {
        const pumpKey = createPositionKey(pRow, pCol);
        const tile = grid[pRow][pCol];
        const dirs = getHvPumpDirections(tile, grid, pRow, pCol);

        if (!dirs) continue;

        // Inlet side tiles (excluding the pump itself)
        const {row: inletRow, col: inletCol} = getNeighborPosition(pRow, pCol, dirs.inlet);
        const inletTiles = getConnectedTilesExcluding(
            grid, inletRow, inletCol, pumpKey, new Set(), 'pump',
        );

        // Outlet side tiles (excluding the pump itself)
        const {row: outletRow, col: outletCol} = getNeighborPosition(pRow, pCol, dirs.outlet);
        const outletTiles = getConnectedTilesExcluding(
            grid, outletRow, outletCol, pumpKey, new Set(), 'pump',
        );

        const systemTileKeys = new Set(
            tiles.map(({row, col}) => createPositionKey(row, col)),
        );

        const inletSystemTiles = inletTiles.filter(({row, col}) => {
            const k = createPositionKey(row, col);
            return systemTileKeys.has(k) && !assigned.has(k) && !hvPumpKeys.has(k);
        });
        const outletSystemTiles = outletTiles.filter(({row, col}) => {
            const k = createPositionKey(row, col);
            return systemTileKeys.has(k) && !assigned.has(k) && !hvPumpKeys.has(k);
        });

        // Resolve strongest vacuum for each side independently.
        // Include the HV pump tile's own current vacuum in the inlet
        // calculation — the pump tile belongs to the inlet zone but is
        // excluded from inletSystemTiles. Without this, HIGH_VACUUM
        // persisted on the pump tile (from a previous activation) is lost.
        let inletStrongest = findStrongestVacuum(grid, inletSystemTiles, ignoredKeys);
        let outletStrongest = findStrongestVacuum(grid, outletSystemTiles, ignoredKeys);

        const pumpVacuum = grid[pRow][pCol].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[pumpVacuum] > VACUUM_PERSISTENCE_PRIORITY[inletStrongest]) {
            inletStrongest = pumpVacuum;
        }

        // When one side has no passable tiles (dead-end closed valve),
        // inherit the strongest from the other side
        if (inletSystemTiles.length === 0 && outletSystemTiles.length > 0) {
            if (VACUUM_PERSISTENCE_PRIORITY[outletStrongest] > VACUUM_PERSISTENCE_PRIORITY[inletStrongest]) {
                inletStrongest = outletStrongest;
            }
        } else if (outletSystemTiles.length === 0 && inletSystemTiles.length > 0) {
            if (VACUUM_PERSISTENCE_PRIORITY[inletStrongest] > VACUUM_PERSISTENCE_PRIORITY[outletStrongest]) {
                outletStrongest = inletStrongest;
            }
        }

        // Apply to inlet side
        for (const {row, col} of inletSystemTiles) {
            grid[row][col].state.vacuum = inletStrongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
            assigned.add(createPositionKey(row, col));
        }

        // Apply to outlet side
        for (const {row, col} of outletSystemTiles) {
            grid[row][col].state.vacuum = outletStrongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
            assigned.add(createPositionKey(row, col));
        }

        // The HV pump tile itself gets the inlet-side vacuum level
        if (!assigned.has(pumpKey)) {
            grid[pRow][pCol].state.vacuum = inletStrongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
            assigned.add(pumpKey);
        }
    }

    // Any remaining tiles not covered — apply simple persistence.
    const unassigned = tiles.filter(({row, col}) => !assigned.has(createPositionKey(row, col)));
    if (unassigned.length > 0) {
        const strongest = findStrongestVacuum(grid, unassigned, ignoredKeys);
        for (const {row, col} of unassigned) {
            grid[row][col].state.vacuum = strongest as typeof VACUUM_STATES[keyof typeof VACUUM_STATES];
        }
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

/**
 * Determines the effective vacuum state for one side of a valve.
 *
 * When the side contains an HV pump, the traversal will include tiles from
 * both sides of the HV pump (since it's passable). In that case, we resolve
 * the vacuum state using only the zone closest to the valve — i.e. the zone
 * between the valve and the HV pump, not the zone on the far side.
 *
 * This is critical: without it, HIGH_VACUUM from the HV pump's inlet side
 * leaks through to the valve's side detection, hiding the mixed pressure state.
 *
 * The `valveKey` parameter identifies the valve tile that was excluded from
 * traversal, so we can determine which HV pump direction faces the valve.
 */
const getEffectiveSideVacuum = (
    grid: Grid,
    sideTiles: TilePosition[],
    valveKey?: string,
): string => {
    // Check if this side contains an HV pump
    const hvPumpInSide = sideTiles.find(({row, col}) =>
        isHvPump(grid[row][col].component?.id),
    );

    if (!hvPumpInSide) {
        // No HV pump — simple: strongest vacuum across all tiles on this side
        let strongest = VACUUM_STATES.AIR as string;
        for (const {row, col} of sideTiles) {
            const v = grid[row][col].state.vacuum;
            if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
                strongest = v;
            }
        }
        return strongest;
    }

    // HV pump found — we need to figure out which zone of the HV pump
    // faces the valve. We split the side tiles into the zone between
    // the valve and the HV pump (near zone) and the zone on the far side.
    // The near zone's strongest vacuum is the effective state for this side.
    const hvRow = hvPumpInSide.row;
    const hvCol = hvPumpInSide.col;
    const hvPumpKey = createPositionKey(hvRow, hvCol);
    const hvTile = grid[hvRow][hvCol];
    const dirs = getHvPumpDirections(hvTile, grid, hvRow, hvCol);

    if (!dirs) {
        // Can't determine directions — fall back to simple strongest
        let strongest = VACUUM_STATES.AIR as string;
        for (const {row, col} of sideTiles) {
            const v = grid[row][col].state.vacuum;
            if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
                strongest = v;
            }
        }
        return strongest;
    }

    // Get tiles on each side of the HV pump
    const {row: inletRow, col: inletCol} = getNeighborPosition(hvRow, hvCol, dirs.inlet);
    const inletZoneTiles = getConnectedTilesExcluding(
        grid, inletRow, inletCol, hvPumpKey, new Set(), 'pump',
    );
    const {row: outletRow, col: outletCol} = getNeighborPosition(hvRow, hvCol, dirs.outlet);
    const outletZoneTiles = getConnectedTilesExcluding(
        grid, outletRow, outletCol, hvPumpKey, new Set(), 'pump',
    );

    // Determine which HV pump direction faces toward the valve.
    // If valveKey is provided, check which zone's neighbor position matches it.
    if (valveKey) {
        const inletNeighborKey = createPositionKey(inletRow, inletCol);
        const outletNeighborKey = createPositionKey(outletRow, outletCol);

        if (inletNeighborKey === valveKey) {
            // Inlet faces the valve — near zone is inlet side.
            // It's empty (valve is excluded), so use the HV pump tile's vacuum.
            return hvTile.state.vacuum;
        }
        if (outletNeighborKey === valveKey) {
            // Outlet faces the valve — near zone is outlet side.
            // It's empty (valve is excluded), so use the HV pump tile's vacuum.
            return hvTile.state.vacuum;
        }
    }

    // Fallback: use overlap detection for cases where the valve is not
    // directly adjacent (there are tiles between valve and HV pump).
    const sideKeys = new Set(sideTiles.map(({row, col}) => createPositionKey(row, col)));
    const sideNonHvKeys = new Set(
        sideTiles
            .filter(({row, col}) => !isHvPump(grid[row][col].component?.id))
            .map(({row, col}) => createPositionKey(row, col)),
    );

    const inletOverlap = inletZoneTiles.some(({row, col}) => sideNonHvKeys.has(createPositionKey(row, col)));
    const outletOverlap = outletZoneTiles.some(({row, col}) => sideNonHvKeys.has(createPositionKey(row, col)));

    let nearZoneTiles: TilePosition[];
    if (inletOverlap && !outletOverlap) {
        nearZoneTiles = inletZoneTiles.filter(({row, col}) => sideKeys.has(createPositionKey(row, col)));
    } else if (outletOverlap && !inletOverlap) {
        nearZoneTiles = outletZoneTiles.filter(({row, col}) => sideKeys.has(createPositionKey(row, col)));
    } else if (!inletOverlap && !outletOverlap) {
        // Neither zone has tiles on this side — use HV pump's own vacuum
        return hvTile.state.vacuum;
    } else {
        nearZoneTiles = sideTiles;
    }

    let strongest = VACUUM_STATES.AIR as string;
    for (const {row, col} of nearZoneTiles) {
        const v = grid[row][col].state.vacuum;
        if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
            strongest = v;
        }
    }
    return strongest;
};

const collectBridgeValveSideStates = (
    grid: Grid,
    row: number,
    col: number,
): Set<string> | null => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return null;
    }

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return null;

    const componentVisited = new Set<string>();
    const sideVacuumStates = new Set<string>();

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump',
        );
        if (sideTiles.length === 0) continue;

        // Use HV-pump-aware vacuum resolution for this side
        const sideState = getEffectiveSideVacuum(grid, sideTiles, blockedKey);
        sideVacuumStates.add(sideState);
    }
    return sideVacuumStates;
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

    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    if (!sideVacuumStates) return false;

    // Any two different vacuum states with no active pump = mixed pressure.
    return sideVacuumStates.size >= 2;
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
    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    if (!sideVacuumStates) return false;
    if (sideVacuumStates.size < 2) return false;
    return (
        sideVacuumStates.has(VACUUM_STATES.AIR) &&
        sideVacuumStates.has(VACUUM_STATES.HIGH_VACUUM)
    );
};

/**
 * An air-vacuum bridge valve stays latched (keeps Undefined + error) as long
 * as the valve is open and the system still has Undefined vacuum. This
 * prevents the error from disappearing on subsequent recalculations when
 * the original pressure difference has already been equalized.
 *
 * The latch clears when:
 * - The valve is closed
 * - The system no longer has Undefined vacuum (e.g. venting cleared it)
 */
const isLatchedAirVacuumBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    if (
        !tile?.component ||
        !isValve(tile.component.id) ||
        isVentingValve(tile.component.id) ||
        tile.state.control !== 'open'
    ) {
        return false;
    }

    // Only latch if this valve was previously flagged as air-vacuum bridge
    const key = createPositionKey(row, col);
    if (!recalculateSimulationState._lastAirVacuumBridgeValveKeys.has(key)) {
        return false;
    }

    // Stay latched as long as the valve is open and system has Undefined
    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    return connected.some(({row: r, col: c}) => grid[r][c].state.vacuum === VACUUM_STATES.Undefined);
};

const getAirVacuumBridgeValvePositions = (grid: Grid): TilePosition[] => {
    const valves: TilePosition[] = [];
    grid.forEach((row, rowIndex) =>
        row.forEach((_, colIndex) => {
            if (
                isAirVacuumBridgeValve(grid, rowIndex, colIndex) ||
                isLatchedAirVacuumBridgeValve(grid, rowIndex, colIndex)
            ) {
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
 *
 * When the inlet neighbor is not passable (e.g. a closed valve directly
 * adjacent), the traversal returns no tiles. In that case we fall back to
 * checking the pump tile's own vacuum — since the pump belongs to a
 * connected system whose vacuum was already resolved, its state.vacuum
 * reliably indicates whether forevacuum has reached it.
 */
const hvPumpInletHasForevacuum = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row][col];
    const dirs = getHvPumpDirections(tile, grid, row, col);
    if (!dirs) return false;
    const pumpKey = createPositionKey(row, col);
    const {row: inletRow, col: inletCol} = getNeighborPosition(row, col, dirs.inlet);
    const inletTiles = getConnectedTilesExcluding(grid, inletRow, inletCol, pumpKey, new Set(), 'pump');

    if (inletTiles.length > 0) {
        return inletTiles.some(({row: r, col: c}) => {
            const vacuum = grid[r][c].state.vacuum;
            return vacuum === VACUUM_STATES.FORE_VACUUM || vacuum === VACUUM_STATES.HIGH_VACUUM;
        });
    }

    // Inlet neighbor is not passable (e.g. closed valve). Fall back to the
    // pump tile's own vacuum which reflects the system-level vacuum.
    const pumpVacuum = tile.state.vacuum;
    return pumpVacuum === VACUUM_STATES.FORE_VACUUM || pumpVacuum === VACUUM_STATES.HIGH_VACUUM;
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

        // If the winning pump is an HV pump, only apply HIGH_VACUUM to
        // the inlet side + the pump itself. The outlet side keeps whatever
        // vacuum level it already has (FORE_VACUUM, AIR, etc.).
        if (isHvPump(pumpComponentId)) {
            const hvRow = firstActivePump.row;
            const hvCol = firstActivePump.col;
            const pumpKey = createPositionKey(hvRow, hvCol);
            const dirs = getHvPumpDirections(grid[hvRow][hvCol], grid, hvRow, hvCol);

            if (dirs) {
                const {row: inletRow, col: inletCol} = getNeighborPosition(hvRow, hvCol, dirs.inlet);
                const inletTiles = getConnectedTilesExcluding(
                    grid, inletRow, inletCol, pumpKey, new Set(), 'pump',
                );
                // Apply HIGH_VACUUM only to inlet-side tiles + the pump itself
                applySafePumpVacuum(
                    grid,
                    [...inletTiles, {row: hvRow, col: hvCol}],
                    pumpComponentId,
                );
            } else {
                applySafePumpVacuum(grid, [{row: firstActivePump.row, col: firstActivePump.col}], pumpComponentId);
            }
            return;
        }

        // Non-HV pump: apply vacuum to the entire system as before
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
 */
export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGrid(grid);

    // Both detections run on the OLD grid (before recalculation). This is
    // correct because:
    // - They need to see the pressure difference at the moment a valve is
    //   opened (before persistence equalizes vacuums).
    // - When an HV pump is turned off, the old grid still has it ON, so
    //   hasActivePump returns true and mixed-pressure is naturally skipped.
    const mixedPressureValves = getMixedPressureBridgeValvePositions(grid);
    const airVacuumValves = getAirVacuumBridgeValvePositions(grid);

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
    // Only apply HIGH_VACUUM to the inlet-side tiles + the pump itself.
    newGrid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
            if (!hvPumpInletHasForevacuum(newGrid, rowIndex, colIndex)) return;

            const pumpKey = createPositionKey(rowIndex, colIndex);
            const dirs = getHvPumpDirections(tile, newGrid, rowIndex, colIndex);
            if (!dirs) return;

            const {row: inletRow, col: inletCol} = getNeighborPosition(rowIndex, colIndex, dirs.inlet);
            const inletTiles = getConnectedTilesExcluding(
                newGrid, inletRow, inletCol, pumpKey, new Set(), 'pump',
            );

            applySafePumpVacuum(
                newGrid,
                [...inletTiles, {row: rowIndex, col: colIndex}],
                tile.component!.id,
            );
        }),
    );

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);

    // Populate per-side vacuum on valves and HV pumps for visualization.
    // Must come last — reads final vacuum values from neighbors.
    populateVacuumSides(newGrid);

    return newGrid;
};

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