/**
 * layeredGraph.ts
 *
 * Builds per-vacuum-layer connectivity graphs from the tile grid.
 *
 * KEY IDEA:
 *   Components that act as boundaries (HV pumps, valves) get TWO internal
 *   port-nodes — one for each connected side. Whether those two ports are
 *   linked internally depends on the vacuum layer:
 *
 *   HV pump (on or off):
 *     AIR          → connected  (air flows through freely)
 *     FORE_VACUUM  → connected  (forevacuum passes through)
 *     HIGH_VACUUM  → DISCONNECTED (high vacuum can NEVER cross an HV pump)
 *     Undefined    → connected
 *
 *   Regular valve (open):
 *     All layers   → connected
 *
 *   Regular valve (closed):
 *     All layers   → DISCONNECTED
 *
 *   Venting valve (closed):
 *     AIR / FORE_VACUUM / HIGH_VACUUM → connected (closed venting valves
 *         don't block in standard 'pump' traversal — they only block in
 *         'vent' mode which we handle separately)
 *     Undefined    → connected
 *
 *   Simple components (pipe, chamber, gauge, fore-vacuum pump, pumping stand):
 *     Single port-node — no internal edge concept.
 *
 * The graph is built from the grid and is a pure derived structure. The grid
 * remains the source of truth; this graph is used for traversal only.
 */

import {Grid, TilePosition} from '../../types';
import {VACUUM_STATES, VacuumState} from './vacuumPolicy';
import {isHvPump, isValve, isVentingValve} from '../../utils/componentMetadata';
import {Direction, DIRECTION_MAP, getNeighborPosition, getOppositeDirection} from '../../utils/direction';
import {createPositionKey} from '../../utils/graphTraversal';
import {getHvPumpDirections} from '../../utils/hvPumpHelpers';

// ─── Types ────────────────────────────────────────────────────────────────────

/** Port side identifier for dual-port components. */
export type PortSide = 'A' | 'B';

/**
 * Unique identifier for a port node.
 *   Single-port tiles: "row,col"
 *   Dual-port tiles:   "row,col:A" or "row,col:B"
 */
export type PortNodeId = string;

/** A node in the layer graph. */
export interface PortNode {
    id: PortNodeId;
    tileRow: number;
    tileCol: number;
    /** null for single-port components */
    side: PortSide | null;
    /** The direction this port faces (for dual-port tiles). null for single-port. */
    direction: Direction | null;
    /** IDs of port-nodes on neighbouring tiles that this port connects to. */
    externalNeighbors: PortNodeId[];
}

/** Per-layer connectivity graph. */
export interface LayerGraph {
    /** All port-nodes in this layer. */
    nodes: Map<PortNodeId, PortNode>;
    /**
     * Internal edges for dual-port tiles.
     * Key = tile position key ("row,col").
     * Value = whether port A and port B are linked in this layer.
     */
    internalEdges: Map<string, boolean>;
}

/** All four vacuum layers. */
export type VacuumLayers = Map<VacuumState, LayerGraph>;

// ─── ID helpers ───────────────────────────────────────────────────────────────

export const createPortNodeId = (row: number, col: number, side?: PortSide): PortNodeId =>
    side ? `${row},${col}:${side}` : `${row},${col}`;

export const parsePortNodeId = (id: PortNodeId): { row: number; col: number; side: PortSide | null } => {
    const colonIdx = id.indexOf(':');
    if (colonIdx === -1) {
        const [row, col] = id.split(',').map(Number);
        return {row, col, side: null};
    }
    const posStr = id.substring(0, colonIdx);
    const side = id.substring(colonIdx + 1) as PortSide;
    const [row, col] = posStr.split(',').map(Number);
    return {row, col, side};
};

/** Given a port node ID, return the tile position key ("row,col"). */
export const portNodeToTileKey = (id: PortNodeId): string => {
    const colonIdx = id.indexOf(':');
    return colonIdx === -1 ? id : id.substring(0, colonIdx);
};

// ─── Dual-port detection ──────────────────────────────────────────────────────

/**
 * Returns true if this component type uses two internal port-nodes.
 * Currently: HV pumps and regular valves (not venting valves — they have
 * only 1 connection max, so they're always single-port).
 */
const isDualPortComponent = (componentId: string | null | undefined): boolean => {
    if (!componentId) return false;
    return isHvPump(componentId) || (isValve(componentId) && !isVentingValve(componentId));
};

// ─── Internal edge rules ──────────────────────────────────────────────────────

/**
 * Determines whether a dual-port tile's two internal ports are connected
 * in the given vacuum layer.
 */
const getInternalEdgeConnected = (
    grid: Grid,
    row: number,
    col: number,
    layer: VacuumState,
): boolean => {
    const tile = grid[row][col];
    const id = tile.component?.id;

    if (isHvPump(id)) {
        // HV pumps ALWAYS block HIGH_VACUUM from crossing, regardless of
        // on/off state. The pump is a physical barrier to high vacuum.
        // The on/off state only determines whether it *generates* high vacuum.
        if (layer === VACUUM_STATES.HIGH_VACUUM) {
            return false;
        }
        // For other layers (AIR, FORE_VACUUM, Undefined), the pump is transparent
        return true;
    }

    if (isValve(id) && !isVentingValve(id)) {
        // Regular valve: open = connected in all layers, closed = disconnected
        return tile.state.control === 'open';
    }

    // Shouldn't reach here for non-dual-port components, but default to connected
    return true;
};

// ─── Resolving which direction maps to which port side ────────────────────────

interface DualPortMapping {
    dirA: Direction;
    dirB: Direction;
}

/**
 * For a dual-port tile, determines which of its two connected directions
 * maps to port A and port B.
 *
 * For HV pumps: A = inlet direction, B = outlet direction.
 * For valves: A = first connected direction (in DIRECTION_ORDER), B = second.
 */
const getDualPortMapping = (
    grid: Grid,
    row: number,
    col: number,
): DualPortMapping | null => {
    const tile = grid[row][col];

    if (isHvPump(tile.component?.id)) {
        const dirs = getHvPumpDirections(tile, grid, row, col);
        if (!dirs) return null;
        return {dirA: dirs.inlet, dirB: dirs.outlet};
    }

    // Regular valve: find the two connected directions
    const connectedDirs: Direction[] = [];
    for (const dir of Object.keys(DIRECTION_MAP) as Direction[]) {
        if (!tile.connections[dir]) continue;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
        const neighbor = grid[nRow]?.[nCol];
        if (neighbor?.component && neighbor.connections[getOppositeDirection(dir)]) {
            connectedDirs.push(dir);
        }
    }
    if (connectedDirs.length !== 2) return null;
    return {dirA: connectedDirs[0], dirB: connectedDirs[1]};
};

// ─── Graph builder ────────────────────────────────────────────────────────────

/**
 * Builds the complete set of per-vacuum-layer graphs from the grid.
 *
 * Each layer has the same set of port-nodes (the topology of the grid
 * doesn't change between layers), but the internal edges for dual-port
 * tiles may differ.
 */
export const buildLayerGraphs = (grid: Grid): VacuumLayers => {
    const layers: VacuumState[] = [
        VACUUM_STATES.AIR,
        VACUUM_STATES.FORE_VACUUM,
        VACUUM_STATES.HIGH_VACUUM,
        VACUUM_STATES.Undefined,
    ];

    // ── Step 1: Build port nodes (shared structure across layers) ──────────

    // For each tile, determine if it's dual-port or single-port and create
    // the appropriate nodes. Also record the direction→portNodeId mapping
    // so we can wire up external neighbors.
    //
    // directionToPort: for a tile at (row,col), maps each connected direction
    // to the PortNodeId that faces that direction.
    const directionToPort = new Map<string, Map<Direction, PortNodeId>>();
    const allNodes = new Map<PortNodeId, PortNode>();
    // Track which tiles are dual-port and their mappings
    const dualPortMappings = new Map<string, DualPortMapping>();

    for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < grid[row].length; col++) {
            const tile = grid[row][col];
            if (!tile.component) continue;

            const tileKey = createPositionKey(row, col);
            const dirMap = new Map<Direction, PortNodeId>();

            if (isDualPortComponent(tile.component.id)) {
                const mapping = getDualPortMapping(grid, row, col);
                if (mapping) {
                    dualPortMappings.set(tileKey, mapping);

                    const idA = createPortNodeId(row, col, 'A');
                    const idB = createPortNodeId(row, col, 'B');

                    allNodes.set(idA, {
                        id: idA,
                        tileRow: row,
                        tileCol: col,
                        side: 'A',
                        direction: mapping.dirA,
                        externalNeighbors: [],
                    });
                    allNodes.set(idB, {
                        id: idB,
                        tileRow: row,
                        tileCol: col,
                        side: 'B',
                        direction: mapping.dirB,
                        externalNeighbors: [],
                    });

                    dirMap.set(mapping.dirA, idA);
                    dirMap.set(mapping.dirB, idB);
                } else {
                    // Dual-port component without 2 valid connections — treat as single
                    const id = createPortNodeId(row, col);
                    allNodes.set(id, {
                        id,
                        tileRow: row,
                        tileCol: col,
                        side: null,
                        direction: null,
                        externalNeighbors: [],
                    });
                    for (const dir of Object.keys(DIRECTION_MAP) as Direction[]) {
                        if (tile.connections[dir]) dirMap.set(dir, id);
                    }
                }
            } else {
                // Single-port component: one node handles all directions
                const id = createPortNodeId(row, col);
                allNodes.set(id, {
                    id,
                    tileRow: row,
                    tileCol: col,
                    side: null,
                    direction: null,
                    externalNeighbors: [],
                });
                for (const dir of Object.keys(DIRECTION_MAP) as Direction[]) {
                    if (tile.connections[dir]) dirMap.set(dir, id);
                }
            }

            directionToPort.set(tileKey, dirMap);
        }
    }

    // ── Step 2: Wire up external neighbors ────────────────────────────────

    for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < grid[row].length; col++) {
            const tile = grid[row][col];
            if (!tile.component) continue;

            const tileKey = createPositionKey(row, col);
            const dirMap = directionToPort.get(tileKey);
            if (!dirMap) continue;

            for (const [dir, portId] of dirMap) {
                const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir as Direction);
                const neighbor = grid[nRow]?.[nCol];
                if (!neighbor?.component) continue;

                const oppositeDir = getOppositeDirection(dir as Direction);
                if (!neighbor.connections[oppositeDir]) continue;

                const neighborKey = createPositionKey(nRow, nCol);
                const neighborDirMap = directionToPort.get(neighborKey);
                if (!neighborDirMap) continue;

                const neighborPortId = neighborDirMap.get(oppositeDir);
                if (!neighborPortId) continue;

                // Add the neighbor using Map lookup
                const node = allNodes.get(portId);
                if (node && !node.externalNeighbors.includes(neighborPortId)) {
                    node.externalNeighbors.push(neighborPortId);
                }
            }
        }
    }

    // ── Step 3: Create per-layer graphs ───────────────────────────────────

    const vacuumLayers: VacuumLayers = new Map();

    for (const layer of layers) {
        const nodeMap = new Map<PortNodeId, PortNode>();
        for (const [, node] of allNodes) {
            // Clone the node so each layer has its own copy
            nodeMap.set(node.id, {
                ...node,
                externalNeighbors: [...node.externalNeighbors],
            });
        }

        const internalEdges = new Map<string, boolean>();
        for (const [tileKey, _mapping] of dualPortMappings) {
            const [row, col] = tileKey.split(',').map(Number);
            internalEdges.set(tileKey, getInternalEdgeConnected(grid, row, col, layer));
        }

        vacuumLayers.set(layer, {nodes: nodeMap, internalEdges});
    }

    return vacuumLayers;
};

// ─── Layer graph traversal ────────────────────────────────────────────────────

/**
 * Returns all port-node IDs reachable from `startId` in the given layer.
 *
 * Traversal follows:
 *   1. External edges (neighbor connections between tiles)
 *   2. Internal edges (A↔B within a dual-port tile), IF the layer allows it
 *
 * This single function replaces getConnectedTiles + getConnectedTilesExcluding
 * + the FlowMode branching.
 */
export const getReachablePortNodes = (
    layer: LayerGraph,
    startId: PortNodeId,
    visited: Set<PortNodeId> = new Set(),
): PortNodeId[] => {
    if (visited.has(startId)) return [];
    visited.add(startId);

    const node = layer.nodes.get(startId);
    if (!node) return [];

    const reachable: PortNodeId[] = [startId];

    // Follow external edges
    for (const neighborId of node.externalNeighbors) {
        if (visited.has(neighborId)) continue;
        reachable.push(...getReachablePortNodes(layer, neighborId, visited));
    }

    // Follow internal edge (if this is a dual-port tile)
    if (node.side) {
        const tileKey = portNodeToTileKey(startId);
        const isConnected = layer.internalEdges.get(tileKey);
        if (isConnected) {
            const otherSide: PortSide = node.side === 'A' ? 'B' : 'A';
            const otherId = createPortNodeId(node.tileRow, node.tileCol, otherSide);
            if (!visited.has(otherId)) {
                reachable.push(...getReachablePortNodes(layer, otherId, visited));
            }
        }
    }

    return reachable;
};

/**
 * Finds all connected systems (groups of reachable port-nodes) in a layer.
 * Returns an array of arrays — each inner array is a set of PortNodeIds
 * forming one connected system.
 */
export const findLayerSystems = (layer: LayerGraph): PortNodeId[][] => {
    const visited = new Set<PortNodeId>();
    const systems: PortNodeId[][] = [];

    for (const [nodeId] of layer.nodes) {
        if (visited.has(nodeId)) continue;
        const system = getReachablePortNodes(layer, nodeId, visited);
        if (system.length > 0) {
            systems.push(system);
        }
    }

    return systems;
};

// ─── Convenience: port nodes → tile positions ─────────────────────────────────

/**
 * Converts a list of PortNodeIds to unique TilePositions.
 * Includes ALL tiles that have at least one reachable port.
 * Used for system membership checks (hasActivePump, hasOpenVentingValve, etc).
 */
export const portNodesToTilePositions = (portNodeIds: PortNodeId[]): TilePosition[] => {
    const seen = new Set<string>();
    const positions: TilePosition[] = [];

    for (const id of portNodeIds) {
        const tileKey = portNodeToTileKey(id);
        if (seen.has(tileKey)) continue;
        seen.add(tileKey);
        const {row, col} = parsePortNodeId(id);
        positions.push({row, col});
    }

    return positions;
};

/**
 * Converts port nodes to tile positions, but ONLY includes single-port tiles.
 *
 * Dual-port tiles (valves, HV pumps) are excluded because their
 * tile.state.vacuum is ambiguous — one tile cannot represent two different
 * vacuum levels. Their vacuum visualization is handled by vacuumSides.
 *
 * Use this for applying vacuum (applySafePumpVacuum, applyVentingVacuum etc).
 */
export const portNodesToSinglePortTiles = (portNodeIds: PortNodeId[]): TilePosition[] => {
    const seen = new Set<string>();
    const positions: TilePosition[] = [];

    for (const id of portNodeIds) {
        const {row, col, side} = parsePortNodeId(id);
        if (side !== null) continue; // skip dual-port tiles
        const tileKey = portNodeToTileKey(id);
        if (seen.has(tileKey)) continue;
        seen.add(tileKey);
        positions.push({row, col});
    }

    return positions;
};

/**
 * Given a tile position and direction, returns the PortNodeId for the port
 * that faces that direction. Works for both single and dual-port tiles.
 *
 * This is useful when you need to find "what's reachable from the inlet side
 * of this HV pump" — you get the inlet port ID and call getReachablePortNodes.
 */
export const getPortNodeIdForDirection = (
    grid: Grid,
    row: number,
    col: number,
    direction: Direction,
): PortNodeId | null => {
    const tile = grid[row][col];
    if (!tile?.component) return null;

    if (!isDualPortComponent(tile.component.id)) {
        return createPortNodeId(row, col);
    }

    const mapping = getDualPortMapping(grid, row, col);
    if (!mapping) return createPortNodeId(row, col);

    if (mapping.dirA === direction) return createPortNodeId(row, col, 'A');
    if (mapping.dirB === direction) return createPortNodeId(row, col, 'B');
    return null;
};