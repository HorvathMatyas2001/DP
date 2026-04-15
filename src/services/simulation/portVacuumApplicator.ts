import {Grid} from '../../types';
import {VacuumState, VACUUM_STATES} from './vacuumPolicy';
import {isHvPump, isValve, isVentingValve} from '../../utils/componentMetadata';
import {getConnectedNeighborDirections} from '../../utils/connectionHelpers';
import {PortNodeId, parsePortNodeId, LayerGraph} from './layeredGraph';

/**
 * Returns true if this component type should have per-side vacuum (vacuumSides).
 */
const isDualPortComponentId = (componentId: string | null | undefined): boolean => {
    if (!componentId) return false;
    return isHvPump(componentId) || (isValve(componentId) && !isVentingValve(componentId));
};

export const applyVacuumToPortNodes = (
    grid: Grid,
    layer: LayerGraph,
    portNodeIds: PortNodeId[],
    vacuumLevel: VacuumState,
): void => {
    for (const nodeId of portNodeIds) {
        const node = layer.nodes.get(nodeId);
        if (!node) continue;

        const tile = grid[node.tileRow]?.[node.tileCol];
        if (!tile?.component) continue;

        if (node.side === null) {
            // Single-port node
            tile.state.vacuum = vacuumLevel;

            // If this is actually a dual-port component that fell back to
            // single-port (e.g. valve with only 1 connection), also write
            // vacuumSides for all connected directions
            if (isDualPortComponentId(tile.component.id)) {
                if (!tile.state.vacuumSides) tile.state.vacuumSides = {};
                const dirs = getConnectedNeighborDirections(grid, node.tileRow, node.tileCol);
                for (const dir of dirs) {
                    tile.state.vacuumSides[dir] = vacuumLevel;
                }
            }
        } else if (node.direction) {
            // Dual-port node — write to specific direction in vacuumSides
            if (!tile.state.vacuumSides) {
                tile.state.vacuumSides = {};
            }
            tile.state.vacuumSides[node.direction] = vacuumLevel;
        }
    }
};

export const findStrongestPortVacuum = (
    grid: Grid,
    portNodeIds: PortNodeId[],
): VacuumState => {
    const PRIORITY: Record<string, number> = {
        [VACUUM_STATES.AIR]: 0,
        [VACUUM_STATES.FORE_VACUUM]: 1,
        [VACUUM_STATES.HIGH_VACUUM]: 2,
        [VACUUM_STATES.Undefined]: 3,
    };

    let strongest: VacuumState = VACUUM_STATES.AIR;
    for (const nodeId of portNodeIds) {
        const {row, col, side} = parsePortNodeId(nodeId);
        if (side !== null) continue;
        const v = grid[row][col].state.vacuum ?? VACUUM_STATES.AIR;
        if (PRIORITY[v] > PRIORITY[strongest]) {
            strongest = v;
        }
    }
    return strongest;
};