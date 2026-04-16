import {Grid} from '../../types';
import {VacuumState} from './vacuumPolicy';
import {isDualPortComponent} from '../../utils/componentMetadata';
import {getConnectedNeighborDirections} from '../../utils/connectionHelpers';
import {PortNodeId, LayerGraph} from './layeredGraph';

/**
 * Writes `vacuumLevel` to each port node in `portNodeIds`.
 *
 *   Single-port node → tile.state.vacuum
 *   Dual-port node   → tile.state.vacuumSides[node.direction]
 *
 * Edge case: a dual-port component (HV pump, regular valve) with only one
 * valid connection falls back to a single-port node in the graph. In that
 * case we still populate vacuumSides so visualization stays consistent.
 */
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

            // Dual-port component fell back to single-port (only 1 connection).
            // Still populate vacuumSides for every connected direction.
            if (isDualPortComponent(tile.component.id)) {
                if (!tile.state.vacuumSides) tile.state.vacuumSides = {};
                for (const dir of getConnectedNeighborDirections(grid, node.tileRow, node.tileCol)) {
                    tile.state.vacuumSides[dir] = vacuumLevel;
                }
            }
        } else if (node.direction) {
            // Dual-port node — write to specific direction in vacuumSides
            if (!tile.state.vacuumSides) tile.state.vacuumSides = {};
            tile.state.vacuumSides[node.direction] = vacuumLevel;
        }
    }
};