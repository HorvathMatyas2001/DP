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
 *   Venting valves are single-port (max 1 connection) and don't appear as
 *   dual-port tiles here. They're handled as regular single-port components.
 *
 *   Simple components (pipe, chamber, gauge, fore-vacuum pump, pumping stand):
 *     Single port-node — no internal edge concept.
 *
 * The grid is the source of truth; this graph is a pure derived structure.
 */

import {Grid, TilePosition} from '../../types';
import {VACUUM_STATES, VacuumState} from './vacuumPolicy';
import {isHvPump, isValve, isVentingValve, isDualPortComponent} from '../../utils/componentMetadata';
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
    nodes: Map<PortNodeId, PortNode>;
    /** For each dual-port tile ("row,col" key), whether A↔B is linked in this layer. */
    internalEdges: Map<string, boolean>;
}

/** All four vacuum layers. */
export type VacuumLayers = Map<VacuumState, LayerGraph>;

// ─── ID helpers ───────────────────────────────────────────────────────────────

export const createPortNodeId = (row: number, col: number, side?: PortSide): PortNodeId =>
    side ? `${row},${col}:${side}` : `${row},${col}`;

export const parsePortNodeId = (id: PortNodeId): {row: number; col: number; side: PortSide | null} => {
    const colonIdx = id.indexOf(':');
    if (colonIdx === -1) {
        const [row, col] = id.split(',').map(Number);
        return {row, col, side: null};
    }
    const [row, col] = id.substring(0, colonIdx).split(',').map(Number);
    return {row, col, side: id.substring(colonIdx + 1) as PortSide};
};

/** Given a port node ID, return the tile position key ("row,col"). */
export const portNodeToTileKey = (id: PortNodeId): string => {
    const colonIdx = id.indexOf(':');
    return colonIdx === -1 ? id : id.substring(0, colonIdx);
};

// ─── Internal edge rules ──────────────────────────────────────────────────────

/**
 * Whether a dual-port tile's two internal ports are connected in `layer`.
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
        // HV pumps ALWAYS block HIGH_VACUUM — regardless of on/off state.
        // The pump is a physical barrier to high vacuum; on/off only affects
        // whether it *generates* high vacuum.
        return layer !== VACUUM_STATES.HIGH_VACUUM;
    }

    if (isValve(id) && !isVentingValve(id)) {
        return tile.state.control === 'open';
    }

    // Not actually reachable for non-dual-port components, but default safe.
    return true;
}

// ─── Resolving which direction maps to which port side ────────────────────────

interface DualPortMapping {
    dirA: Direction;
    dirB: Direction;
}

/**
 * For a dual-port tile, determines which of its two connected directions
 * maps to port A and port B.
 *   HV pumps: A = inlet, B = outlet.
 *   Valves:   A = first connected direction (DIRECTION_ORDER), B = second.
 */
const getDualPortMapping = (grid: Grid, row: number, col: number): DualPortMapping | null => {
    const tile = grid[row][col];

    if (isHvPump(tile.component?.id)) {
        const dirs = getHvPumpDirections(tile, grid, row, col);
        return dirs ? {dirA: dirs.inlet, dirB: dirs.outlet} : null;
    }

    const connectedDirs: Direction[] = [];
    for (const dir of Object.keys(DIRECTION_MAP) as Direction[]) {
        if (!tile.connections[dir]) continue;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
        const neighbor = grid[nRow]?.[nCol];
        if (neighbor?.component && neighbor.connections[getOppositeDirection(dir)]) {
            connectedDirs.push(dir);
        }
    }
    return connectedDirs.length === 2 ? {dirA: connectedDirs[0], dirB: connectedDirs[1]} : null;
};

// ─── Graph builder ────────────────────────────────────────────────────────────

const ALL_LAYERS: VacuumState[] = [
    VACUUM_STATES.AIR,
    VACUUM_STATES.FORE_VACUUM,
    VACUUM_STATES.HIGH_VACUUM,
    VACUUM_STATES.Undefined,
];

/**
 * Builds the complete set of per-vacuum-layer graphs from the grid.
 *
 * Every layer has the same port-nodes (grid topology is constant across
 * layers); only internal edges for dual-port tiles differ between layers.
 */
export const buildLayerGraphs = (grid: Grid): VacuumLayers => {
    // directionToPort: (tileKey) → (direction → PortNodeId facing that direction)
    const directionToPort = new Map<string, Map<Direction, PortNodeId>>();
    const allNodes = new Map<PortNodeId, PortNode>();
    const dualPortMappings = new Map<string, DualPortMapping>();

    // ── Step 1: Build port nodes (shared structure across layers) ─────────
    for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < grid[row].length; col++) {
            const tile = grid[row][col];
            if (!tile.component) continue;

            const tileKey = createPositionKey(row, col);
            const dirMap = new Map<Direction, PortNodeId>();

            const mapping = isDualPortComponent(tile.component.id)
                ? getDualPortMapping(grid, row, col)
                : null;

            if (mapping) {
                dualPortMappings.set(tileKey, mapping);

                const idA = createPortNodeId(row, col, 'A');
                const idB = createPortNodeId(row, col, 'B');

                allNodes.set(idA, {
                    id: idA, tileRow: row, tileCol: col,
                    side: 'A', direction: mapping.dirA, externalNeighbors: [],
                });
                allNodes.set(idB, {
                    id: idB, tileRow: row, tileCol: col,
                    side: 'B', direction: mapping.dirB, externalNeighbors: [],
                });

                dirMap.set(mapping.dirA, idA);
                dirMap.set(mapping.dirB, idB);
            } else {
                // Single-port (or dual-port fallback with != 2 connections):
                // one node handles every connected direction.
                const id = createPortNodeId(row, col);
                allNodes.set(id, {
                    id, tileRow: row, tileCol: col,
                    side: null, direction: null, externalNeighbors: [],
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

            const dirMap = directionToPort.get(createPositionKey(row, col));
            if (!dirMap) continue;

            for (const [dir, portId] of dirMap) {
                const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
                const neighbor = grid[nRow]?.[nCol];
                if (!neighbor?.component) continue;

                const oppositeDir = getOppositeDirection(dir);
                if (!neighbor.connections[oppositeDir]) continue;

                const neighborPortId = directionToPort.get(createPositionKey(nRow, nCol))?.get(oppositeDir);
                if (!neighborPortId) continue;

                const node = allNodes.get(portId);
                if (node && !node.externalNeighbors.includes(neighborPortId)) {
                    node.externalNeighbors.push(neighborPortId);
                }
            }
        }
    }

    // ── Step 3: Clone node graph once per layer, compute internal edges ──
    const vacuumLayers: VacuumLayers = new Map();

    for (const layer of ALL_LAYERS) {
        const nodeMap = new Map<PortNodeId, PortNode>();
        for (const node of allNodes.values()) {
            nodeMap.set(node.id, {
                ...node,
                externalNeighbors: [...node.externalNeighbors],
            });
        }

        const internalEdges = new Map<string, boolean>();
        for (const tileKey of dualPortMappings.keys()) {
            const [row, col] = tileKey.split(',').map(Number);
            internalEdges.set(tileKey, getInternalEdgeConnected(grid, row, col, layer));
        }

        vacuumLayers.set(layer, {nodes: nodeMap, internalEdges});
    }

    return vacuumLayers;
};

// ─── Layer graph traversal ────────────────────────────────────────────────────

/**
 * All port-node IDs reachable from `startId` in the given layer.
 * Follows external edges (tile→neighbor) and internal edges (A↔B within a
 * dual-port tile, if the layer allows it).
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

    for (const neighborId of node.externalNeighbors) {
        if (!visited.has(neighborId)) {
            reachable.push(...getReachablePortNodes(layer, neighborId, visited));
        }
    }

    if (node.side && layer.internalEdges.get(portNodeToTileKey(startId))) {
        const otherId = createPortNodeId(node.tileRow, node.tileCol, node.side === 'A' ? 'B' : 'A');
        if (!visited.has(otherId)) {
            reachable.push(...getReachablePortNodes(layer, otherId, visited));
        }
    }

    return reachable;
};

/**
 * All connected systems in a layer — each element is a group of PortNodeIds
 * forming one connected component.
 */
export const findLayerSystems = (layer: LayerGraph): PortNodeId[][] => {
    const visited = new Set<PortNodeId>();
    const systems: PortNodeId[][] = [];

    for (const nodeId of layer.nodes.keys()) {
        if (visited.has(nodeId)) continue;
        const system = getReachablePortNodes(layer, nodeId, visited);
        if (system.length > 0) systems.push(system);
    }

    return systems;
};

// ─── Port nodes → tile positions ─────────────────────────────────────────────

/**
 * Unique tile positions covering all tiles that have at least one port in
 * `portNodeIds`. Used for system membership checks (hasActivePump,
 * hasOpenVentingValve, etc).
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