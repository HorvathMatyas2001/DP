import {Grid, TilePosition} from '../types';
import {cloneGrid} from '../utils/gridHelpers';
import {
    applyUnsafeVacuum,
    applyVentingVacuum,
    asVacuumState,
    getPumpVacuumLevel,
    VACUUM_PERSISTENCE_PRIORITY,
    VACUUM_STATES,
    VacuumState,
} from './simulation/vacuumPolicy';
import {
    isDualPortComponent,
    isHvPump,
    isPump,
    isPumpingStand,
    isValve,
    isVentingValve,
} from '../utils/componentMetadata';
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
    createPortNodeId,
    findLayerSystems,
    getReachablePortNodes,
    parsePortNodeId,
    portNodesToTilePositions,
    PortNodeId,
    VacuumLayers,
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
    'Chamber is under vacuum or forevacuum without an active pump — it must be vented or connected to a running pump';
const FOREVAC_OFF_NEEDS_AIROUT_MESSAGE =
    'Fore-vacuum pump is off while the system is under vacuum — the system must be vented';
const CONFLICTING_PUMPS_MESSAGE =
    'Two different vacuum-generating pumps are running against each other — this may cause equipment damage';

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const hasOpenVentingValve = (grid: Grid, tiles: TilePosition[]): boolean =>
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

/**
 * Returns true if the tiles contain two or more DIFFERENT types of active
 * non-HV pumps (e.g. a pumping-stand AND a fore-vacuum pump both ON).
 * Same-type pumps (fore-vacuum + fore-vacuum) are fine — they agree.
 * HV pumps are excluded because they operate on a different vacuum level.
 */
const hasConflictingNonHvPumps = (grid: Grid, tiles: TilePosition[]): boolean => {
    const activeNonHvPumpIds = new Set<string>();
    for (const {row, col} of tiles) {
        const t = grid[row][col];
        const id = t.component?.id;
        if (id && isPump(id) && !isHvPump(id) && t.state.control === 'on') {
            activeNonHvPumpIds.add(id);
        }
    }
    return activeNonHvPumpIds.size >= 2;
};

/**
 * The strongest vacuum present among the given tiles, using the shared
 * persistence priority (AIR < FORE_VACUUM < HIGH_VACUUM < Undefined).
 */
const findStrongestVacuum = (grid: Grid, tiles: TilePosition[]): VacuumState => {
    let strongest: VacuumState = VACUUM_STATES.AIR;
    for (const {row, col} of tiles) {
        const v = asVacuumState(grid[row][col].state.vacuum);
        if (VACUUM_PERSISTENCE_PRIORITY[v] > VACUUM_PERSISTENCE_PRIORITY[strongest]) {
            strongest = v;
        }
    }
    return strongest;
};

/** Get all port IDs belonging to a single tile (one for single-port, two for dual-port). */
const getTilePortIds = (grid: Grid, row: number, col: number): PortNodeId[] => {
    const tile = grid[row][col];
    if (!tile.component) return [];
    if (isDualPortComponent(tile.component.id)) {
        return [createPortNodeId(row, col, 'A'), createPortNodeId(row, col, 'B')];
    }
    return [createPortNodeId(row, col)];
};

/**
 * True if opening this valve would join two systems that have different
 * types of active non-HV pumps on each side.
 */
const isConflictingPumpBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return false;

    const componentVisited = new Set<string>();
    const pumpTypesPerSide: Set<string>[] = [];

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'pump',
        );
        if (sideTiles.length === 0) continue;

        const sideTypes = new Set<string>();
        for (const {row: r, col: c} of sideTiles) {
            const t = grid[r][c];
            const id = t.component?.id;
            if (id && isPump(id) && !isHvPump(id) && t.state.control === 'on') {
                sideTypes.add(id);
            }
        }
        if (sideTypes.size > 0) pumpTypesPerSide.push(sideTypes);
    }

    if (pumpTypesPerSide.length < 2) return false;

    // Collect all pump types across all sides
    const allTypes = new Set<string>();
    for (const side of pumpTypesPerSide) {
        for (const t of side) allTypes.add(t);
    }
    return allTypes.size >= 2;
};

// ─── Persistent vacuum ─────────────────────────────────────────────────────────

/**
 * When no active pump is running in a system, vacuum persists at the
 * strongest level present among single-port tiles. Dual-port tiles take
 * the same level on both sides (we're on the AIR layer, so HV pumps
 * remain transparent here).
 */
const applyPersistentVacuum = (grid: Grid, tiles: TilePosition[], layers: VacuumLayers): void => {
    const airLayer = layers.get(VACUUM_STATES.AIR)!;

    const singlePortTiles = tiles.filter(({row, col}) => {
        const id = grid[row][col].component?.id;
        return id && !isDualPortComponent(id);
    });

    const strongest = findStrongestVacuum(grid, singlePortTiles);

    const allPortNodes: PortNodeId[] = [];
    const visited = new Set<PortNodeId>();

    for (const {row, col} of tiles) {
        for (const portId of getTilePortIds(grid, row, col)) {
            if (!visited.has(portId) && airLayer.nodes.has(portId)) {
                allPortNodes.push(portId);
                visited.add(portId);
            }
        }
    }
    applyVacuumToPortNodes(grid, airLayer, allPortNodes, strongest);
};

// ─── HV pump inlet check ─────────────────────────────────────────────────────

/**
 * True if the HV pump's inlet side is backed by a running fore-vac pump
 * AND the outlet port currently sees FORE_VACUUM / HIGH_VACUUM.
 *
 * Uses the HIGH_VACUUM layer — traversal from the outlet port stays on the
 * outlet side because the pump's internal A↔B edge is disconnected there.
 * (Port B = outlet; HIGH_VACUUM reachability from B gives us the outlet side.)
 */
const hvPumpInletHasForevacuum = (
    grid: Grid,
    row: number,
    col: number,
    layers: VacuumLayers,
): boolean => {
    if (!getHvPumpDirections(grid[row][col], grid, row, col)) return false;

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

        // (1) A running non-HV pump must be reachable.
        if (isPump(t.component.id) && !isHvPump(t.component.id) && t.state.control === 'on') {
            hasRunningForevacPump = true;
        }

        // (2) The outlet port must actually be under forevacuum (not Undefined / AIR).
        const portVacuum = node.direction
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
 * Applies vacuum to one connected system using port-level granularity.
 *
 * Single-port tiles: vacuum written to tile.state.vacuum
 * Dual-port tiles:   vacuum written to the specific direction in vacuumSides
 *
 * This is the key improvement over writing one ambiguous value to a
 * dual-port tile — each port gets its own vacuum.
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
        const level = hasActivePump(grid, allTiles) ? VACUUM_STATES.Undefined : VACUUM_STATES.AIR;
        applyVacuumToPortNodes(grid, airLayer, systemPortNodes, level);
        return;
    }

    // Non-HV pump(s) set the base vacuum — but only if they all agree on type.
    // If two DIFFERENT non-HV pump types are both running, the result is Undefined.
    const activeNonHvPumps = allTiles.filter(({row, col}) => {
        const t = grid[row][col];
        return isPump(t.component?.id) && !isHvPump(t.component?.id) && t.state.control === 'on';
    });

    if (activeNonHvPumps.length > 0) {
        const pumpTypeIds = new Set(
            activeNonHvPumps.map(({row, col}) => grid[row][col].component!.id),
        );
        if (pumpTypeIds.size >= 2) {
            applyVacuumToPortNodes(grid, airLayer, systemPortNodes, VACUUM_STATES.Undefined);
            return;
        } else {
            const pumpId = grid[activeNonHvPumps[0].row][activeNonHvPumps[0].col].component?.id;
            const vacuumLevel = getPumpVacuumLevel(pumpId);

            if (vacuumLevel === VACUUM_STATES.HIGH_VACUUM) {
                // Pumping-stand produces high vacuum — must NOT cross HV pump boundaries.
                // Use the HIGH_VACUUM layer which has HV pumps as barriers.
                const hvLayer = layers.get(VACUUM_STATES.HIGH_VACUUM)!;
                for (const {row, col} of activeNonHvPumps) {
                    const portId = createPortNodeId(row, col);
                    if (!hvLayer.nodes.has(portId)) continue;
                    const reachable = getReachablePortNodes(hvLayer, portId, new Set());
                    applyVacuumToPortNodes(grid, hvLayer, reachable, VACUUM_STATES.HIGH_VACUUM);
                }
            } else {
                // Forevacuum pumps — apply across the whole AIR-layer system normally.
                applyVacuumToPortNodes(grid, airLayer, systemPortNodes, vacuumLevel);
            }
        }
    }

    // Active HV pumps override the inlet side with HIGH_VACUUM.
    const activeHvPumps = allTiles.filter(({row, col}) => {
        const t = grid[row][col];
        return (
            isHvPump(t.component?.id) &&
            t.state.control === 'on' &&
            hvPumpInletHasForevacuum(grid, row, col, layers)
        );
    });

    for (const {row, col} of activeHvPumps) {
        const hvLayer = layers.get(VACUUM_STATES.HIGH_VACUUM);
        if (!hvLayer) continue;

        const inletPortId = createPortNodeId(row, col, 'A');
        if (!hvLayer.nodes.has(inletPortId)) continue;

        const reachable = getReachablePortNodes(hvLayer, inletPortId, new Set());
        applyVacuumToPortNodes(grid, hvLayer, reachable, VACUUM_STATES.HIGH_VACUUM);
    }

    // No pumps at all: check if an HV pump is stranded (ON but lost fore-vac supply).
    if (activeNonHvPumps.length === 0 && activeHvPumps.length === 0) {
        const strandedHvPump = allTiles.find(({row, col}) => {
            const t = grid[row][col];
            return isHvPump(t.component?.id) && t.state.control === 'on';
        });

        if (strandedHvPump) {
            // Read from OLD grid — newGrid's vacuumSides was already reset.
            const oldHvTile = oldGrid[strandedHvPump.row][strandedHvPump.col];
            const hvDirs = getHvPumpDirections(oldHvTile, oldGrid, strandedHvPump.row, strandedHvPump.col);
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
 * of the directly connected neighbor port. Keeps valve visualization
 * consistent with the adjacent network.
 */
const syncValveSideVacuumFromNeighbors = (grid: Grid): void => {
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            const id = tile.component?.id;
            if (!id || !isValve(id) || isVentingValve(id)) return;
            if (!tile.state.vacuumSides) tile.state.vacuumSides = {};

            for (const dir of getConnectedNeighborDirections(grid, rowIndex, colIndex)) {
                const {row: nRow, col: nCol} = getNeighborPosition(rowIndex, colIndex, dir);
                const neighbor = grid[nRow]?.[nCol];
                if (!neighbor?.component) continue;

                const neighborSide = neighbor.state.vacuumSides?.[getOppositeDirection(dir)];
                tile.state.vacuumSides[dir] = neighborSide ?? asVacuumState(neighbor.state.vacuum);
            }
        }),
    );
};

// ─── Bridge-valve hazard detection ────────────────────────────────────────────
// NOTE: These still use the old graphTraversal functions. They can be
// migrated to layered graphs in a future pass.

const isOpenBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    const tile = grid[row]?.[col];
    const id = tile?.component?.id;
    return !!id && isValve(id) && !isVentingValve(id) && tile.state.control === 'open';
};

const isBridgeValveHazard = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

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

const collectBridgeValveSideStates = (grid: Grid, row: number, col: number): Set<VacuumState> | null => {
    if (!isOpenBridgeValve(grid, row, col)) return null;

    const blockedKey = createPositionKey(row, col);
    const neighbors = getConnectedNeighbors(grid, row, col);
    if (neighbors.length < 2) return null;

    const componentVisited = new Set<string>();
    const sideVacuumStates = new Set<VacuumState>();

    for (const neighbor of neighbors) {
        const neighborKey = createTileKey(neighbor);
        if (componentVisited.has(neighborKey)) continue;

        // 'hv_barrier' so each side stops at HV pump boundaries.
        const sideTiles = getConnectedTilesExcluding(
            grid, neighbor.row, neighbor.col, blockedKey, componentVisited, 'hv_barrier',
        );

        if (sideTiles.length === 0) {
            // Blocked immediately by an HV pump. Read its per-side vacuum
            // facing this valve to get precise vacuum on this side.
            const neighborTile = grid[neighbor.row]?.[neighbor.col];
            if (neighborTile?.component && isHvPump(neighborTile.component.id)) {
                const dirTowardValve = getDirectionBetween(neighbor.row, neighbor.col, row, col);
                const hvSideVacuum = neighborTile.state.vacuumSides?.[dirTowardValve];
                sideVacuumStates.add(hvSideVacuum ?? asVacuumState(neighborTile.state.vacuum));
                componentVisited.add(neighborKey);
            }
            continue;
        }

        sideVacuumStates.add(findStrongestVacuum(grid, sideTiles));
    }
    return sideVacuumStates;
};

const isMixedPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    if (connected.length === 0 || hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected)) {
        return false;
    }

    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    return !!sideVacuumStates && sideVacuumStates.size >= 2;
};

const isLatchedMixedPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

    const key = createPositionKey(row, col);
    if (!recalculateSimulationState._lastMixedPressureBridgeValveKeys.has(key)) return false;

    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');

    // Unlike the air/vacuum latch, a running pump DOES resolve mixed pressure
    // — it pumps down the air side. An open venting valve also resolves it.
    return !(hasActivePump(grid, connected) || hasOpenVentingValve(grid, connected));
};

const isUnknownPressureBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;
    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    return connected.some(({row: r, col: c}) => asVacuumState(grid[r][c].state.vacuum) === VACUUM_STATES.Undefined);
};

const isAirVacuumBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

    const sideVacuumStates = collectBridgeValveSideStates(grid, row, col);
    if (!sideVacuumStates) return false;

    // "Large pressure difference" hazard is AIR + HIGH_VACUUM only.
    // AIR + FOREVACUUM is handled by isMixedPressureBridgeValve instead.
    return (
        sideVacuumStates.has(VACUUM_STATES.AIR) &&
        sideVacuumStates.has(VACUUM_STATES.HIGH_VACUUM)
    );
};

const isLatchedAirVacuumBridgeValve = (grid: Grid, row: number, col: number): boolean => {
    if (!isOpenBridgeValve(grid, row, col)) return false;

    const key = createPositionKey(row, col);
    if (!recalculateSimulationState._lastAirVacuumBridgeValveKeys.has(key)) return false;

    // Only an open venting valve resolves the hazard (vents to air).
    // An active pump does NOT resolve an AIR + HIGH_VACUUM / AIR + FOREVACUUM
    // hazard once the pressure difference has already been bridged —
    // the latch holds until the user physically resolves the situation.
    const connected = getConnectedTiles(grid, row, col, new Set(), 'pump');
    return !hasOpenVentingValve(grid, connected);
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
    for (const {row, col} of valves) {
        const affectedTiles = getConnectedTiles(grid, row, col, new Set(), 'pump');
        applyUnsafeVacuum(grid, affectedTiles);

        // applyUnsafeVacuum only writes tile.state.vacuum; stamp the
        // per-side map on dual-port tiles too so visualization matches.
        for (const {row: r, col: c} of affectedTiles) {
            const t = grid[r][c];
            if (!t.component) continue;
            if (!isDualPortComponent(t.component.id)) continue;
            if (!t.state.vacuumSides) continue;

            for (const dir of Object.keys(t.state.vacuumSides) as (keyof typeof t.state.vacuumSides)[]) {
                t.state.vacuumSides[dir] = VACUUM_STATES.Undefined;
            }
        }
    }
};

/**
 * After all systems have had vacuum applied, finalize per-tile vacuum:
 *   - non-dual-port: drop vacuumSides, ensure vacuum is a real state
 *   - dual-port:     clear vacuum (ambiguous), default any missing
 *                    connected direction's side to AIR
 */
const finalizeTileVacuumState = (grid: Grid): void => {
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;

            if (!isDualPortComponent(tile.component.id)) {
                tile.state.vacuumSides = undefined;
                tile.state.vacuum = asVacuumState(tile.state.vacuum);
                return;
            }

            tile.state.vacuum = null;
            if (!tile.state.vacuumSides) tile.state.vacuumSides = {};

            for (const dir of getConnectedNeighborDirections(grid, rowIndex, colIndex)) {
                if (tile.state.vacuumSides[dir] === undefined) {
                    tile.state.vacuumSides[dir] = VACUUM_STATES.AIR;
                }
            }
        }),
    );
};

// ─── Core simulation ──────────────────────────────────────────────────────────

/**
 * Recalculates all vacuum states across the grid.
 *
 * ARCHITECTURE: The layered graph model. Instead of two passes with
 * different FlowModes (pump + hv_barrier), we build per-vacuum-layer
 * connectivity graphs once. The HIGH_VACUUM layer naturally has
 * disconnected internal edges at HV pumps, so traversal from the inlet
 * side never reaches the outlet side. No special-casing needed.
 */
export const recalculateSimulationState = (grid: Grid): Grid => {
    const newGrid = cloneGrid(grid);
    normalizeBidirectionalConnections(newGrid);

    // Reset all vacuumSides — they'll be freshly populated below.
    newGrid.forEach(row => row.forEach(tile => { tile.state.vacuumSides = undefined; }));

    // Bridge-valve detections run on the OLD grid (before recalculation).
    const mixedPressureValves = getMixedPressureBridgeValvePositions(grid);
    const airVacuumValves = getAirVacuumBridgeValvePositions(grid);

    recalculateSimulationState._lastAirVacuumBridgeValveKeys = new Set(
        airVacuumValves.map(({row, col}) => createPositionKey(row, col)),
    );
    recalculateSimulationState._lastMixedPressureBridgeValveKeys = new Set(
        mixedPressureValves.map(({row, col}) => createPositionKey(row, col)),
    );

    // ── Pass 1: Apply vacuum using the AIR layer for system discovery ────
    // AIR layer: HV pumps connected (air flows through), closed valves
    // disconnected — equivalent to the old 'pump' FlowMode.
    const layers = buildLayerGraphs(newGrid);
    const airLayer = layers.get(VACUUM_STATES.AIR)!;

    for (const system of findLayerSystems(airLayer)) {
        applyVacuumToSystem(newGrid, system, layers, grid);
    }

    // ── Pass 2: Re-check active HV pumps ─────────────────────────────────
    // Rebuild layers after pass 1 so the graph reflects updated vacuum
    // state. This matters when one HV pump's inlet depends on another's
    // outlet — hvPumpInletHasForevacuum reads tile vacuum states.
    const layersAfterPass1 = buildLayerGraphs(newGrid);
    const hvLayerAfterPass1 = layersAfterPass1.get(VACUUM_STATES.HIGH_VACUUM);

    if (hvLayerAfterPass1) {
        newGrid.forEach((row, rowIndex) =>
            row.forEach((tile, colIndex) => {
                if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
                if (!hvPumpInletHasForevacuum(newGrid, rowIndex, colIndex, layersAfterPass1)) return;

                const inletPortId = createPortNodeId(rowIndex, colIndex, 'A');
                if (!hvLayerAfterPass1.nodes.has(inletPortId)) return;

                const reachable = getReachablePortNodes(hvLayerAfterPass1, inletPortId, new Set());
                applyVacuumToPortNodes(newGrid, hvLayerAfterPass1, reachable, VACUUM_STATES.HIGH_VACUUM);
            }),
        );
    }

    applyMixedPressureBridgeVacuum(newGrid, mixedPressureValves);
    applyMixedPressureBridgeVacuum(newGrid, airVacuumValves);

    resetEmptyTileVacuum(newGrid);
    finalizeTileVacuumState(newGrid);
    syncValveSideVacuumFromNeighbors(newGrid);

    return newGrid;
};

// Latch sets for bridge-valve hazards: persist across recalculations.
// Attached as function members so validateGrid / getControlFlickerTiles
// can read them without a separate module-level export.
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

    const {row, col} = lastControlChange;
    const tile = grid[row]?.[col];
    if (!tile?.component) return [];

    const id = tile.component.id;
    const connectedPump = () => getConnectedTiles(grid, row, col, new Set(), 'pump');

    // Non-HV pump running with an open venting valve in the same system
    if (isPump(id) && !isHvPump(id) && tile.state.control === 'on') {
        const connected = connectedPump();
        if (hasOpenVentingValve(grid, connected)) return [lastControlChange];
        if (hasConflictingNonHvPumps(grid, connected)) return [lastControlChange];
        return [];
    }

    // Non-HV pump turned OFF — flicker if an HV pump in the system now lacks fore-vac
    if (isPump(id) && !isHvPump(id) && tile.state.control === 'off') {
        const connected = connectedPump();
        const layers = buildLayerGraphs(grid);
        const hasAffectedHvPump = connected.some(({row: r, col: c}) => {
            const t = grid[r][c];
            return (
                isHvPump(t.component?.id) &&
                t.state.control === 'on' &&
                !hvPumpInletHasForevacuum(grid, r, c, layers)
            );
        });
        return hasAffectedHvPump ? [lastControlChange] : [];
    }

    // Venting valve opened while an active pump is in the system
    if (isVentingValve(id) && tile.state.control === 'open') {
        const connected = getConnectedTiles(grid, row, col, new Set(), 'vent');
        return hasActivePump(grid, connected) ? [lastControlChange] : [];
    }

    // Regular valve opened creating a bridge hazard or mixed pressure
    if (isValve(id) && !isVentingValve(id) && tile.state.control === 'open') {
        const key = createPositionKey(row, col);
        const isHazard =
            isBridgeValveHazard(grid, row, col) ||
            isUnknownPressureBridgeValve(grid, row, col) ||
            isConflictingPumpBridgeValve(grid, row, col) ||
            recalculateSimulationState._lastAirVacuumBridgeValveKeys.has(key);
        return isHazard ? [lastControlChange] : [];
    }

    // HV pump: flicker on missing fore-vac, OR if a venting valve is open
    if (isHvPump(id) && tile.state.control === 'on') {
        const connected = connectedPump();
        const layers = buildLayerGraphs(grid);
        const ventingHazard = hasOpenVentingValve(grid, connected);
        const prereqMissing = !hvPumpInletHasForevacuum(grid, row, col, layers);
        return (ventingHazard || prereqMissing) ? [lastControlChange] : [];
    }

    return [];
};

// ─── Grid validation ──────────────────────────────────────────────────────────

export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];

    // Pump-damage: active pumps with open venting valves in the same system
    for (const tiles of findConnectedSystems(grid, 'pump').values()) {
        if (!hasOpenVentingValve(grid, tiles) || !hasActivePump(grid, tiles)) continue;
        for (const {row, col} of tiles) {
            const tile = grid[row][col];
            if (isPump(tile.component?.id) && tile.state.control === 'on') {
                errors.push({row, col, message: PUMP_DAMAGE_MESSAGE, severity: 'error'});
            }
        }
    }
    // Conflicting non-HV pump types running in the same system
    for (const tiles of findConnectedSystems(grid, 'pump').values()) {
        if (!hasConflictingNonHvPumps(grid, tiles)) continue;
        for (const {row, col} of tiles) {
            const tile = grid[row][col];
            const id = tile.component?.id;
            if (id && isPump(id) && !isHvPump(id) && tile.state.control === 'on') {
                errors.push({row, col, message: CONFLICTING_PUMPS_MESSAGE, severity: 'warning'});
            }
        }
    }

    // Mixed pressure (unknown)
    grid.forEach((row, rowIndex) =>
        row.forEach((_, colIndex) => {
            if (isUnknownPressureBridgeValve(grid, rowIndex, colIndex)) {
                errors.push({
                    row: rowIndex, col: colIndex,
                    message: VALVE_MIXED_PRESSURE_MESSAGE, severity: 'warning',
                });
            }
        }),
    );

    // AIR + HIGH_VACUUM large-pressure-difference (latched set)
    recalculateSimulationState._lastAirVacuumBridgeValveKeys.forEach(key => {
        const [row, col] = key.split(',').map(Number);
        const tile = grid[row]?.[col];
        if (tile?.component && isValve(tile.component.id) && !isVentingValve(tile.component.id)) {
            errors.push({row, col, message: VALVE_AIR_VACUUM_MESSAGE, severity: 'error'});
        }
    });

    // HV pump forevacuum check
    const layers = buildLayerGraphs(grid);
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (!isHvPump(tile.component?.id) || tile.state.control !== 'on') return;
            if (!hvPumpInletHasForevacuum(grid, rowIndex, colIndex, layers)) {
                errors.push({
                    row: rowIndex, col: colIndex,
                    message: HV_PUMP_FOREVACUUM_REQUIRED_MESSAGE, severity: 'warning',
                });
            }
        }),
    );

    // Chamber check: if under vacuum/forevacuum/undefined, needs a running pump
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (tile.component?.id !== 'chamber') return;
            if (asVacuumState(tile.state.vacuum) === VACUUM_STATES.AIR) return;

            const connected = getConnectedTiles(grid, rowIndex, colIndex, new Set(), 'pump');
            if (hasActivePump(grid, connected)) return;

            errors.push({
                row: rowIndex, col: colIndex,
                message: CHAMBER_NEEDS_PUMP_MESSAGE, severity: 'warning',
            });
        }),
    );

    // Fore-vac pump OFF while still under vacuum — must be aired out
    grid.forEach((row, rowIndex) =>
        row.forEach((tile, colIndex) => {
            if (tile.component?.id !== 'fore-vacuum') return;
            if (tile.state.control === 'on') return;
            if (asVacuumState(tile.state.vacuum) === VACUUM_STATES.AIR) return;

            errors.push({
                row: rowIndex, col: colIndex,
                message: FOREVAC_OFF_NEEDS_AIROUT_MESSAGE, severity: 'warning',
            });
        }),
    );

    return errors;
};