import {Grid, TilePosition} from '../types';
import {cloneGrid} from '../utils/gridHelpers';
import {
    applyUnsafeVacuum,
    applyVentingVacuum,
    getPumpVacuumLevel,
    VACUUM_STATES,
    VacuumState,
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
import {
    buildLayerGraphs,
    findLayerSystems,
    getReachablePortNodes,
    portNodesToTilePositions,
    portNodesToSinglePortTiles,
    parsePortNodeId,
    createPortNodeId,
    VacuumLayers,
    PortNodeId,
} from './simulation/layeredGraph';
import {applyVacuumToPortNodes} from './simulation/portVacuumApplicator';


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
    ignoredKeys: Set<string> = new Set(),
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
 * at the strongest level present among single-port tiles.
 *
 * Uses the HIGH_VACUUM layer to resolve zones independently when HV pumps
 * are present. Applies vacuum at the port level using applyVacuumToPortNodes.
 */
const applyPersistentVacuum = (
    grid: Grid,
    tiles: TilePosition[],
    layers: VacuumLayers,
): void => {
    const hvLayer = layers.get(VACUUM_STATES.HIGH_VACUUM);
    const airLayer = layers.get(VACUUM_STATES.AIR)!;

    const singlePortTiles = tiles.filter(({row, col}) => {
        const t = grid[row][col];
        if (!t.component) return false;
        return !isHvPump(t.component.id) && !(isValve(t.component.id) && !isVentingValve(t.component.id));
    });

    const hasHvPumpInSystem = tiles.some(({row, col}) =>
        isHvPump(grid[row][col].component?.id),
    );

    // Fast path: no HV pumps — find strongest and apply to all port nodes
    if (!hasHvPumpInSystem || !hvLayer) {
        const strongest = findStrongestVacuum(grid, singlePortTiles) as VacuumState;
        const allPortNodes: PortNodeId[] = [];
        const visited = new Set<PortNodeId>();
        for (const {row, col} of tiles) {
            const portIds = getDualPortIds(grid, row, col);
            for (const pid of portIds) {
                if (!visited.has(pid) && airLayer.nodes.has(pid)) {
                    allPortNodes.push(pid);
                    visited.add(pid);
                }
            }
        }
        applyVacuumToPortNodes(grid, airLayer, allPortNodes, strongest);
        // Set HV pump tile.state.vacuum
        for (const {row, col} of tiles) {
            if (isHvPump(grid[row][col].component?.id)) {
                grid[row][col].state.vacuum = strongest;
            }
        }
        return;
    }

    // HV pumps present: resolve each zone in the HV layer independently
    const tileKeySet = new Set(tiles.map(({row, col}) => createPositionKey(row, col)));
    const visited = new Set<PortNodeId>();

    for (const {row, col} of tiles) {
        const tile = grid[row][col];
        if (!tile.component) continue;

        const portIds = getDualPortIds(grid, row, col);

        for (const portId of portIds) {
            if (visited.has(portId)) continue;
            if (!hvLayer.nodes.has(portId)) continue;

            const reachable = getReachablePortNodes(hvLayer, portId, visited);

            // Find strongest vacuum from single-port tiles in this zone
            const zoneSinglePortTiles = portNodesToSinglePortTiles(reachable)
                .filter(({row: r, col: c}) => tileKeySet.has(createPositionKey(r, c)));

            if (zoneSinglePortTiles.length === 0) continue;

            const strongest = findStrongestVacuum(grid, zoneSinglePortTiles) as VacuumState;

            // Apply to ALL port nodes in this zone (including dual-port vacuumSides)
            applyVacuumToPortNodes(grid, hvLayer, reachable, strongest);
        }
    }

    // Set HV pump tile.state.vacuum to inlet-zone value
    for (const {row, col} of tiles) {
        const t = grid[row][col];
        if (!isHvPump(t.component?.id)) continue;
        // Read inlet vacuumSide if available
        const dirs = getHvPumpDirections(t, grid, row, col);
        if (dirs && t.state.vacuumSides?.[dirs.inlet]) {
            t.state.vacuum = t.state.vacuumSides[dirs.inlet]!;
        }
    }

    // Handle remaining unassigned single-port tiles
    const assignedKeys = new Set<string>();
    for (const nodeId of visited) {
        const {row, col, side} = parsePortNodeId(nodeId);
        if (side === null) assignedKeys.add(createPositionKey(row, col));
    }
    const unassigned = singlePortTiles.filter(({row, col}) => !assignedKeys.has(createPositionKey(row, col)));
    if (unassigned.length > 0) {
        const strongest = findStrongestVacuum(grid, unassigned) as VacuumState;
        for (const {row, col} of unassigned) {
            grid[row][col].state.vacuum = strongest;
        }
    }
};

/** Helper: get port IDs for a tile (dual-port or single-port) */
const getDualPortIds = (grid: Grid, row: number, col: number): PortNodeId[] => {
    const tile = grid[row][col];
    if (!tile.component) return [];
    if (isHvPump(tile.component.id) || (isValve(tile.component.id) && !isVentingValve(tile.component.id))) {
        return [createPortNodeId(row, col, 'A'), createPortNodeId(row, col, 'B')];
    }
    return [createPortNodeId(row, col)];
};

// ─── HV pump inlet check ─────────────────────────────────────────────────────

/**
 * Returns true if the inlet side of the HV pump has sufficient vacuum
 * (FORE_VACUUM or HIGH_VACUUM).
 *
 * Uses the HIGH_VACUUM layer — traversal from the inlet port naturally
 * stays on the inlet side because the pump's internal edge is disconnected.
 */
const hvPumpInletHasForevacuum = (
    grid: Grid,
    row: number,
    col: number,
    layers: VacuumLayers,
): boolean => {
    const tile = grid[row][col];
    const dirs = getHvPumpDirections(tile, grid, row, col);
    if (!dirs) return false;

    const hvLayer = layers.get(VACUUM_STATES.HIGH_VACUUM);
    if (!hvLayer) return false;

    const inletPortId = createPortNodeId(row, col, 'A');
    if (!hvLayer.nodes.has(inletPortId)) return false;

    const reachable = getReachablePortNodes(hvLayer, inletPortId, new Set());

    // Check all reachable tiles (excluding the pump itself) for forevacuum
    for (const nodeId of reachable) {
        const {row: r, col: c, side} = parsePortNodeId(nodeId);
        if (r === row && c === col) continue; // skip pump itself

        const t = grid[r]?.[c];
        if (!t?.component) continue;

        // For single-port tiles, check tile.state.vacuum
        if (side === null) {
            const v = t.state.vacuum;
            if (v === VACUUM_STATES.FORE_VACUUM || v === VACUUM_STATES.HIGH_VACUUM) return true;
        }
        // For dual-port tiles, check their vacuumSides for the relevant direction
        if (side !== null) {
            const node = hvLayer.nodes.get(nodeId);
            if (node?.direction) {
                const v = t.state.vacuumSides?.[node.direction];
                if (v === VACUUM_STATES.FORE_VACUUM || v === VACUUM_STATES.HIGH_VACUUM) return true;
            }
        }
    }

    // Fallback: check pump tile's own vacuum
    const pumpVacuum = tile.state.vacuum;
    return pumpVacuum === VACUUM_STATES.FORE_VACUUM || pumpVacuum === VACUUM_STATES.HIGH_VACUUM;
};

// ─── Core system vacuum application ──────────────────────────────────────────

/**
 * Applies vacuum to a connected system using port-level granularity.
 *
 * Single-port tiles: vacuum written to tile.state.vacuum
 * Dual-port tiles: vacuum written to the specific direction in vacuumSides
 *
 * This is the key improvement over the old approach — we never write a single
 * ambiguous vacuum value to a dual-port tile. Each port gets its own vacuum.
 */
const applyVacuumToSystem = (
    grid: Grid,
    systemPortNodes: PortNodeId[],
    layers: VacuumLayers,
): void => {
    const allTiles = portNodesToTilePositions(systemPortNodes);
    const airLayer = layers.get(VACUUM_STATES.AIR)!;

    if (hasOpenVentingValve(grid, allTiles)) {
        if (hasActivePump(grid, allTiles)) {
            // Unsafe: apply undefined to ALL port nodes
            applyVacuumToPortNodes(grid, airLayer, systemPortNodes, VACUUM_STATES.Undefined);
        } else {
            // Venting: apply AIR to ALL port nodes
            applyVacuumToPortNodes(grid, airLayer, systemPortNodes, VACUUM_STATES.AIR);
        }
        return;
    }

    // Find the best non-HV pump — it sets the base vacuum for the system
    const bestNonHvPump = allTiles.find(({row, col}) => {
        const t = grid[row][col];
        return isPump(t.component?.id) && !isHvPump(t.component?.id) && t.state.control === 'on';
    });

    if (bestNonHvPump) {
        const pumpComponentId = grid[bestNonHvPump.row][bestNonHvPump.col].component?.id;
        const vacuumLevel = getPumpVacuumLevel(pumpComponentId);

        // Apply to ALL port nodes in the system (both sides of everything)
        applyVacuumToPortNodes(grid, airLayer, systemPortNodes, vacuumLevel);

        // Also set HV pump tile.state.vacuum for hvPumpInletHasForevacuum
        for (const {row, col} of allTiles) {
            if (isHvPump(grid[row][col].component?.id)) {
                grid[row][col].state.vacuum = vacuumLevel;
            }
        }
    }

    // Active HV pumps override the inlet side with HIGH_VACUUM
    const activeHvPumps = allTiles.filter(({row, col}) => {
        const t = grid[row][col];
        return isHvPump(t.component?.id) && t.state.control === 'on'
            && hvPumpInletHasForevacuum(grid, row, col, layers);
    });

    for (const {row: hvRow, col: hvCol} of activeHvPumps) {
        const hvLayer = layers.get(VACUUM_STATES.HIGH_VACUUM);
        if (!hvLayer) continue;

        const inletPortId = createPortNodeId(hvRow, hvCol, 'A');
        if (!hvLayer.nodes.has(inletPortId)) continue;

        const reachable = getReachablePortNodes(hvLayer, inletPortId, new Set());

        // Apply HIGH_VACUUM to all port nodes on the inlet side
        // This writes to single-port tiles' vacuum AND dual-port tiles' vacuumSides
        applyVacuumToPortNodes(grid, hvLayer, reachable, VACUUM_STATES.HIGH_VACUUM);

        // Set HV pump tile.state.vacuum to inlet value
        grid[hvRow][hvCol].state.vacuum = VACUUM_STATES.HIGH_VACUUM;
    }

    // If no pumps at all, persist vacuum
    if (!bestNonHvPump && activeHvPumps.length === 0) {
        applyPersistentVacuum(grid, allTiles, layers);
    }
};

const resetEmptyTileVacuum = (grid: Grid): void => {
    grid.forEach(row =>
        row.forEach(tile => {
            if (!tile.component) tile.state.vacuum = VACUUM_STATES.AIR;
        }),
    );
};

// ─── Bridge-valve hazard detection ────────────────────────────────────────────
// NOTE: These still use the old graphTraversal functions for now.
// They can be migrated to layered graphs in a future pass.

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
 */
const getEffectiveSideVacuum = (
    grid: Grid,
    sideTiles: TilePosition[],
): string => {
    let strongest = VACUUM_STATES.AIR as string;
    for (const {row, col} of sideTiles) {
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

        // Use 'hv_barrier' so each side stops at HV pump boundaries
        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'hv_barrier',
        );
        if (sideTiles.length === 0) continue;

        const sideState = getEffectiveSideVacuum(grid, sideTiles);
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

const isUnknownPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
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
    return connected.some(({row: r, col: c}) => grid[r][c].state.vacuum === VACUUM_STATES.Undefined);
};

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

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    if (connected.length === 0 || hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected)) {
        return false;
    }

    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    if (!sideVacuumStates) return false;

    return sideVacuumStates.has(VACUUM_STATES.AIR) &&
        (sideVacuumStates.has(VACUUM_STATES.FORE_VACUUM) || sideVacuumStates.has(VACUUM_STATES.HIGH_VACUUM));
};

// const isLatchedMixedPressureValve = (grid: Grid, row: number, col: number): boolean => {
//     const tile = grid[row]?.[col];
//     if (
//         !tile?.component ||
//         !isValve(tile.component.id) ||
//         isVentingValve(tile.component.id) ||
//         tile.state.control !== 'open'
//     ) {
//         return false;
//     }
//
//     const key = createPositionKey(row, col);
//     if (!recalculateSimulationState._lastMixedPressureBridgeValveKeys?.has(key)) {
//         return false;
//     }
//
//     const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
//     return connected.some(({row: r, col: c}) => grid[r][c].state.vacuum === VACUUM_STATES.Undefined);
// };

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

    const key = createPositionKey(row, col);
    if (!recalculateSimulationState._lastAirVacuumBridgeValveKeys.has(key)) {
        return false;
    }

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

// ─── Core simulation ──────────────────────────────────────────────────────────

/**
 * Recalculates all vacuum states across the grid.
 *
 * ARCHITECTURE: Uses the layered graph model. Instead of two passes with
 * different FlowModes (pump + hv_barrier), we build per-vacuum-layer
 * connectivity graphs once, and the HIGH_VACUUM layer naturally has
 * disconnected internal edges at HV pumps — so traversal from the inlet
 * side never reaches the outlet side. No special-casing needed.
 */
export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGrid(grid);

    // Reset all vacuumSides — they will be freshly populated by
    // applyVacuumToPortNodes during vacuum application.
    newGrid.forEach(row =>
        row.forEach(tile => {
            tile.state.vacuumSides = undefined;
        }),
    );

    // Both detections run on the OLD grid (before recalculation).
    const mixedPressureValves = getMixedPressureBridgeValvePositions(grid);
    const airVacuumValves = getAirVacuumBridgeValvePositions(grid);

    recalculateSimulationState._lastAirVacuumBridgeValveKeys = new Set(
        airVacuumValves.map(({row, col}) => createPositionKey(row, col)),
    );

    // ── Build the layered graphs ──────────────────────────────────────────
    // This replaces the old two-pass approach. Each vacuum level gets its
    // own connectivity graph. HV pumps are disconnected in the HIGH_VACUUM
    // layer, closed valves are disconnected in all layers.
    const layers = buildLayerGraphs(newGrid);

    // ── Pass 1: Apply vacuum using the AIR layer for system discovery ─────
    // The AIR layer has HV pumps connected (air flows through), closed valves
    // disconnected — equivalent to the old 'pump' FlowMode.
    const airLayer = layers.get(VACUUM_STATES.AIR)!;
    const airSystems = findLayerSystems(airLayer);

    for (const system of airSystems) {
        applyVacuumToSystem(newGrid, system, layers);
    }

    // ── Pass 2: Re-check active HV pumps ──────────────────────────────────
    // Now that forevacuum has propagated, apply HIGH_VACUUM from each active
    // HV pump's inlet side. The layered graph handles the barrier naturally.
    //
    // We rebuild the layers after pass 1 so the graph reflects the updated
    // vacuum states. This is important because hvPumpInletHasForevacuum
    // reads tile vacuum states.
    const layersAfterPass1 = buildLayerGraphs(newGrid);

    newGrid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
            if (!hvPumpInletHasForevacuum(newGrid, rowIndex, colIndex, layersAfterPass1)) return;

            const hvLayer = layersAfterPass1.get(VACUUM_STATES.HIGH_VACUUM);
            if (!hvLayer) return;

            // Port A = inlet. Get everything reachable from inlet in HV layer.
            const inletPortId = createPortNodeId(rowIndex, colIndex, 'A');
            if (!hvLayer.nodes.has(inletPortId)) return;

            const reachable = getReachablePortNodes(hvLayer, inletPortId, new Set());

            // Apply HIGH_VACUUM to ALL port nodes on the inlet side
            // (single-port tiles get vacuum, dual-port tiles get vacuumSides)
            applyVacuumToPortNodes(newGrid, hvLayer, reachable, VACUUM_STATES.HIGH_VACUUM);
            newGrid[rowIndex][colIndex].state.vacuum = VACUUM_STATES.HIGH_VACUUM;
        }),
    );

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);

    // Ensure dual-port tiles have vacuumSides set. For directions that
    // weren't reached by any system, default to AIR.
    // Ensure dual-port tiles have vacuumSides set. For directions that
    // weren't reached by any system, default to AIR.
    newGrid.forEach(row =>
        row.forEach(tile => {
            if (!tile.component) return;
            const id = tile.component.id;
            const isDualPort = isHvPump(id) || (isValve(id) && !isVentingValve(id));
            if (!isDualPort) {
                tile.state.vacuumSides = undefined;
                return;
            }
            // Initialize vacuumSides if not yet set
            if (!tile.state.vacuumSides) {
                tile.state.vacuumSides = {};
            }
            // Fill in missing directions with AIR
            const dirs: ('UP' | 'DOWN' | 'LEFT' | 'RIGHT')[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
            for (const dir of dirs) {
                if (tile.connections[dir] && tile.state.vacuumSides[dir] === undefined) {
                    tile.state.vacuumSides[dir] = VACUUM_STATES.AIR;
                }
            }
        }),
    );

    return newGrid;
};

recalculateSimulationState._lastAirVacuumBridgeValveKeys = new Set<string>();
recalculateSimulationState._lastMixedPressureBridgeValveKeys = new Set<string>();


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
        // Build layers just for this check
        const layers = buildLayerGraphs(grid);
        const prereqMissing = !hvPumpInletHasForevacuum(grid, lastControlChange.row, lastControlChange.col, layers);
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
        if (tile?.component && isValve(tile.component.id) && !isVentingValve(tile.component.id)) {
            errors.push({
                row,
                col,
                message: VALVE_AIR_VACUUM_MESSAGE,
                severity: 'error',
            });
        }
    });

    // HV pump forevacuum check
    const layers = buildLayerGraphs(grid);
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
            if (!hvPumpInletHasForevacuum(grid, rowIndex, colIndex, layers)) {
                errors.push({
                    row: rowIndex,
                    col: colIndex,
                    message: HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE,
                    severity: 'warning',
                });
            }
        }),
    );

    return errors;
};