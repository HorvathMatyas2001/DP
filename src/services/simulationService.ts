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
import {getConnectedNeighborDirections, normalizeBidirectionalConnections} from '../utils/connectionHelpers';
import {getDirectionBetween, getNeighborPosition, getOppositeDirection} from '../utils/direction';
import {
    buildLayerGraphs,
    findLayerSystems,
    getReachablePortNodes,
    portNodesToTilePositions,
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
    'High vacuum pump requires a running forevacuum pump on the inlet side before activation';
const VALVE_MIXED_PRESSURE_MESSAGE =
    'Opening the valve causes unknown vacuum status (mixing vacuum states).';
const VALVE_AIR_VACUUM_MESSAGE =
    'Opening valve with large pressure difference could have sever consequences';
const CHAMBER_NEEDS_PUMP_MESSAGE =
    'Chamber is under vacuum/forevacuum without a running pump — must be aired out or connected to a running pump';
const FOREVAC_OFF_NEEDS_AIROUT_MESSAGE =
    'Fore-vacuum pump is off while under vacuum/forevacuum — must be aired out';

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

const asVacuumState = (vacuum: VacuumState | null | undefined): VacuumState => vacuum ?? VACUUM_STATES.AIR;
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
        const v = asVacuumState(grid[row][col].state.vacuum);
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
    const airLayer = layers.get(VACUUM_STATES.AIR)!;

    const singlePortTiles = tiles.filter(({row, col}) => {
        const t = grid[row][col];
        if (!t.component) return false;
        return !isHvPump(t.component.id) && !(isValve(t.component.id) && !isVentingValve(t.component.id));
    });

    // Keep persistence based on AIR-layer connectivity so OFF HV pumps stay
    // transparent for air/forevacuum persistence.
    const strongest = findStrongestVacuum(grid, singlePortTiles) as VacuumState;
    const allPortNodes: PortNodeId[] = [];
    const visited = new Set<PortNodeId>();

    for (const {row, col} of tiles) {
        const portIds = getDualPortIds(grid, row, col);
        for (const portId of portIds) {
            if (!visited.has(portId) && airLayer.nodes.has(portId)) {
                allPortNodes.push(portId);
                visited.add(portId);
            }
        }
    }
    applyVacuumToPortNodes(grid, airLayer, allPortNodes, strongest);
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

    const outletPortId = createPortNodeId(row, col, 'B');
    if (!hvLayer.nodes.has(outletPortId)) return false;

    const reachable = getReachablePortNodes(hvLayer, outletPortId, new Set());

    let hasRunningForevacPump = false;
    let outletHasForevacuum = false;

    for (const nodeId of reachable) {
        const node = hvLayer.nodes.get(nodeId);
        if (!node) continue;
        const {row: r, col: c} = parsePortNodeId(nodeId);
        if (r === row && c === col) continue; // skip the HV pump itself

        const t = grid[r]?.[c];
        if (!t?.component) continue;

        // (1) Must have a running fore-vac pump reachable
        if (isPump(t.component.id) && !isHvPump(t.component.id) && t.state.control === 'on') {
            hasRunningForevacPump = true;
        }

        // (2) The outlet port must actually be under forevacuum (not Undefined / AIR)
        const portVacuum: VacuumState = node.direction
            ? asVacuumState(t.state.vacuumSides?.[node.direction])
            : asVacuumState(t.state.vacuum);

        if (portVacuum === VACUUM_STATES.FORE_VACUUM || portVacuum === VACUUM_STATES.HIGH_VACUUM) {
            outletHasForevacuum = true;
        }
    }

    return hasRunningForevacPump && outletHasForevacuum;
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
    oldGrid: Grid,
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
    }

    // If no pumps at all, check if there's an HV pump that lost its forevacuum supply
    if (!bestNonHvPump && activeHvPumps.length === 0) {
        const unsafeHvPump = allTiles.find(({row, col}) => {
            const t = grid[row][col];
            return isHvPump(t.component?.id) && t.state.control === 'on';
        });

        if (unsafeHvPump) {
            // Read from OLD grid — vacuumSides on newGrid was already reset
            const oldHvTile = oldGrid[unsafeHvPump.row][unsafeHvPump.col];
            const hvDirs = getHvPumpDirections(oldHvTile, oldGrid, unsafeHvPump.row, unsafeHvPump.col);
            const wasProducing = hvDirs && oldHvTile.state.vacuumSides?.[hvDirs.inlet] === VACUUM_STATES.HIGH_VACUUM;

            if (wasProducing) {
                applyVacuumToPortNodes(grid, airLayer, systemPortNodes, VACUUM_STATES.Undefined);
            } else {
                applyPersistentVacuum(grid, allTiles, layers);
            }
        } else {
            applyPersistentVacuum(grid, allTiles, layers);
        }
    }
};

const resetEmptyTileVacuum = (grid: Grid): void => {
    grid.forEach(row =>
        row.forEach(tile => {
            if (!tile.component) tile.state.vacuum = VACUUM_STATES.AIR;
        }),
    );
};

/**
 * For regular valves, align each connected side with the effective vacuum
 * of the directly connected neighbor port. This keeps valve side display
 * consistent with adjacent network state.
 */
const syncValveSideVacuumFromNeighbors = (grid: Grid): void => {
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            const componentId = tile.component?.id;
            if (!componentId || !isValve(componentId) || isVentingValve(componentId)) return;
            if (!tile.state.vacuumSides) tile.state.vacuumSides = {};

            const connectedDirs = getConnectedNeighborDirections(grid, rowIndex, colIndex);
            for (const dir of connectedDirs) {
                const {row: nRow, col: nCol} = getNeighborPosition(rowIndex, colIndex, dir);
                const neighbor = grid[nRow]?.[nCol];
                if (!neighbor?.component) continue;

                const opposite = getOppositeDirection(dir);
                const neighborSideVacuum = neighbor.state.vacuumSides?.[opposite];
                tile.state.vacuumSides[dir] = neighborSideVacuum ?? asVacuumState(neighbor.state.vacuum);
            }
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
        const v = asVacuumState(grid[row][col].state.vacuum);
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

        if (sideTiles.length === 0) {
            // The neighbor was blocked by hv_barrier — it's an HV pump.
            // Read its vacuumSides on the direction facing this valve to get
            // the precise vacuum state on this side.
            const neighborTile = grid[neighbor.row]?.[neighbor.col];
            if (neighborTile?.component && isHvPump(neighborTile.component.id)) {
                const dirTowardValve = getDirectionBetween(neighbor.row, neighbor.col, row, col);
                const hvSideVacuum = neighborTile.state.vacuumSides?.[dirTowardValve];
                sideVacuumStates.add(hvSideVacuum ?? asVacuumState(neighborTile.state.vacuum));
                componentVisited.add(neighborKey);
            }
            continue;
        }

        const sideState = getEffectiveSideVacuum(grid, sideTiles);
        sideVacuumStates.add(sideState);
    }
    return sideVacuumStates;
};
const isLatchedMixedPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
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
    if (!recalculateSimulationState._lastMixedPressureBridgeValveKeys.has(key)) {
        return false;
    }

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');

    // Unlike the air/vacuum latch, a running pump DOES resolve a mixed-pressure
    // situation — it pumps down the air side until the mismatch is gone.
    // An open venting valve also resolves it by venting everything to air.
    if (hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected)) {
        return false;
    }

    return true;
}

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
            if (
                isMixedPressureBridgeValve(grid, rowIndex, colIndex) ||
                isLatchedMixedPressureBridgeValve(grid, rowIndex, colIndex)
            ) {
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
    return connected.some(({row: r, col: c}) => asVacuumState(grid[r][c].state.vacuum) === VACUUM_STATES.Undefined);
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

    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    if (!sideVacuumStates) return false;

    // The "large pressure difference" hazard is AIR + HIGH_VACUUM only.
    // AIR + FOREVACUUM is a milder mismatch handled by isMixedPressureBridgeValve,
    // which produces the "mixing vacuum states" warning instead.
    return sideVacuumStates.has(VACUUM_STATES.AIR) &&
        sideVacuumStates.has(VACUUM_STATES.HIGH_VACUUM);
};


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

    // Only an open venting valve resolves the hazard (vents the system to air).
    // An active pump does NOT resolve an AIR + HIGH_VACUUM or AIR + FOREVACUUM
    // hazard once the pressure difference has already been bridged —
    // the latch must hold until the user physically resolves the situation.
    if (hasOpenVentingValve(grid, connected)) {
        return false;
    }

    return true;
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

        // Also set vacuumSides to Undefined on dual-port tiles (HV pumps, valves)
        // since applyUnsafeVacuum only writes tile.state.vacuum
        for (const {row: r, col: c} of affectedTiles) {
            const t = grid[r][c];
            if (!t.component) continue;
            if (isHvPump(t.component.id) || (isValve(t.component.id) && !isVentingValve(t.component.id))) {
                if (t.state.vacuumSides) {
                    for (const dir of Object.keys(t.state.vacuumSides)) {
                        t.state.vacuumSides[dir as keyof typeof t.state.vacuumSides] = VACUUM_STATES.Undefined;
                    }
                }
            }
        }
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
    normalizeBidirectionalConnections(newGrid);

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

    recalculateSimulationState._lastMixedPressureBridgeValveKeys = new Set(
        mixedPressureValves.map(({row, col}) => createPositionKey(row, col)),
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
        applyVacuumToSystem(newGrid, system, layers, grid);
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
        }),
    );

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);

    // Ensure dual-port tiles have vacuumSides set. For directions that
    // weren't reached by any system, default to AIR.
    // Ensure dual-port tiles have vacuumSides set. For directions that
    // weren't reached by any system, default to AIR.
    newGrid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;
            const id = tile.component.id;
            const isDualPort = isHvPump(id) || (isValve(id) && !isVentingValve(id));
            if (!isDualPort) {
                tile.state.vacuumSides = undefined;
                tile.state.vacuum = asVacuumState(tile.state.vacuum);
                return;
            }
            tile.state.vacuum = null;
            // Initialize vacuumSides if not yet set
            if (!tile.state.vacuumSides) {
                tile.state.vacuumSides = {};
            }
            // Fill in missing directions with AIR
            const connectedDirs = getConnectedNeighborDirections(newGrid, rowIndex, colIndex);
            for (const dir of connectedDirs) {
                if (tile.state.vacuumSides[dir] === undefined) {
                    tile.state.vacuumSides[dir] = VACUUM_STATES.AIR;
                }
            }
        }),
    );
    syncValveSideVacuumFromNeighbors(newGrid);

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
    // Non-HV pump turned OFF — flicker if a running HV pump in the system now lacks forevacuum
    if (isPump(tile.component.id) && !isHvPump(tile.component.id) && tile.state.control === 'off') {
        const connected = getConnectedTiles(
            grid, lastControlChange.row, lastControlChange.col, new Set(), 'pump',
        );
        const layers = buildLayerGraphs(grid);
        const hasAffectedHvPump = connected.some(({row, col}) => {
            const t = grid[row][col];
            return (
                isHvPump(t.component?.id) &&
                t.state.control === 'on' &&
                !hvPumpInletHasForevacuum(grid, row, col, layers)
            );
        });
        return hasAffectedHvPump ? [lastControlChange] : [];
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

    // Chamber check: if under vacuum/forevacuum/undefined, needs a running pump in its system
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (tile.component?.id !== 'chamber') return;
            const v = asVacuumState(tile.state.vacuum);
            if (v === VACUUM_STATES.AIR) return; // air is fine, no pump needed

            // Check if there's a running pump in the connected system
            const connected = getConnectedTiles(grid, rowIndex, colIndex, new Set(), 'pump');
            if (hasActivePump(grid, connected)) return; // has a running pump, OK

            errors.push({
                row: rowIndex,
                col: colIndex,
                message: CHAMBER_NEEDS_PUMP_MESSAGE,
                severity: 'warning',
            });
        }),
    );

    // Fore-vacuum pump check: if OFF but under vacuum/forevacuum, needs to be aired out
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (tile.component?.id !== 'fore-vacuum') return;
            if (tile.state.control === 'on') return; // pump is running, fine
            const v = asVacuumState(tile.state.vacuum);
            if (v === VACUUM_STATES.AIR) return; // already at air, fine

            errors.push({
                row: rowIndex,
                col: colIndex,
                message: FOREVAC_OFF_NEEDS_AIROUT_MESSAGE,
                severity: 'warning',
            });
        }),
    );

    return errors;
};