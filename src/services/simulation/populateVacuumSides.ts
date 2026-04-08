/**
 * populateVacuumSides.ts
 *
 * After the simulation has resolved all tile vacuum states, this function
 * walks the grid and writes `state.vacuumSides` on every regular valve and
 * HV pump. Each entry maps a connected direction to the vacuum level visible
 * on that side.
 *
 * The key insight: we cannot simply read the immediate neighbor's vacuum
 * because that neighbor might be a closed valve (whose state.vacuum is stale
 * AIR) or an HV pump (which stores only one zone's vacuum). Instead we
 * traverse the connected tiles on each side (excluding the current tile) and
 * take the strongest vacuum found — exactly mirroring what the simulation
 * itself computes for zone-level vacuum.
 *
 * This is the SINGLE SOURCE OF TRUTH for split-badge visualization.
 */
import {Grid} from '../../types';
import type {VacuumSides} from '../../types/component';
import {VacuumState, VACUUM_STATES} from './vacuumPolicy';
import {isHvPump, isValve, isVentingValve} from '../../utils/componentMetadata';
import {Direction, DIRECTION_ORDER, getNeighborPosition, getOppositeDirection} from '../../utils/direction';
import {createPositionKey, getConnectedTilesExcluding} from '../../utils/graphTraversal';

/**
 * Persistence priority — same order used in the simulation for
 * `findStrongestVacuum`. AIR < FORE_VACUUM < HIGH_VACUUM < Undefined.
 */
const PRIORITY: Record<string, number> = {
    [VACUUM_STATES.AIR]: 0,
    [VACUUM_STATES.FORE_VACUUM]: 1,
    [VACUUM_STATES.HIGH_VACUUM]: 2,
    [VACUUM_STATES.Undefined]: 3,
};

/**
 * Determines the vacuum visible from tile at `(row, col)` looking in
 * `direction` by traversing the connected system on that side.
 *
 * We start from the neighbor in `direction`, exclude the current tile,
 * and collect all reachable tiles (using 'pump' mode — closed valves
 * block traversal). The strongest vacuum among those tiles is the
 * effective vacuum for this side.
 *
 * If no passable tiles are found (e.g. the neighbor is a closed valve
 * with nothing behind it), we fall back to the current tile's own
 * vacuum — the sealed dead-end shares the current tile's system vacuum.
 */
const resolveSideVacuum = (
    grid: Grid,
    row: number,
    col: number,
    direction: Direction,
): VacuumState => {
    const tile = grid[row][col];
    if (!tile.connections[direction]) return VACUUM_STATES.Undefined;

    const {row: nRow, col: nCol} = getNeighborPosition(row, col, direction);
    const neighbor = grid[nRow]?.[nCol];

    if (!neighbor?.component) return VACUUM_STATES.Undefined;
    if (!neighbor.connections[getOppositeDirection(direction)]) return VACUUM_STATES.Undefined;

    // Traverse the system on this side, excluding the current tile
    const excludedKey = createPositionKey(row, col);
    const sideTiles = getConnectedTilesExcluding(
        grid, nRow, nCol, excludedKey, new Set(), 'pump',
    );

    if (sideTiles.length > 0) {
        // Find strongest vacuum among all tiles on this side
        let strongest: VacuumState = VACUUM_STATES.AIR;
        for (const {row: r, col: c} of sideTiles) {
            const v = grid[r][c].state.vacuum;
            if (PRIORITY[v] > PRIORITY[strongest]) {
                strongest = v;
            }
        }
        return strongest;
    }

    // No passable tiles on this side (e.g. neighbor is a closed valve
    // forming a dead-end). The sealed pocket shares the current tile's
    // system vacuum.
    return tile.state.vacuum;
};

/**
 * Populates `state.vacuumSides` on every regular valve and HV pump in the grid.
 * Must be called AFTER all vacuum levels have been resolved (passes 1 & 2,
 * mixed-pressure overrides, and empty-tile reset).
 */
export const populateVacuumSides = (grid: Grid): void => {
    for (let row = 0; row < grid.length; row++) {
        for (let col = 0; col < grid[row].length; col++) {
            const tile = grid[row][col];
            if (!tile.component) continue;

            const id = tile.component.id;
            const needsSides =
                (isValve(id) && !isVentingValve(id)) || isHvPump(id);

            if (!needsSides) {
                tile.state.vacuumSides = undefined;
                continue;
            }

            // Find the two connected directions
            const connectedDirs = DIRECTION_ORDER.filter(dir => {
                if (!tile.connections[dir]) return false;
                const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
                const neighbor = grid[nRow]?.[nCol];
                return neighbor?.component && neighbor.connections[getOppositeDirection(dir)];
            });

            if (connectedDirs.length !== 2) {
                tile.state.vacuumSides = undefined;
                continue;
            }

            const sides: VacuumSides = {};
            for (const dir of connectedDirs) {
                sides[dir] = resolveSideVacuum(grid, row, col, dir);
            }
            tile.state.vacuumSides = sides;
        }
    }
};