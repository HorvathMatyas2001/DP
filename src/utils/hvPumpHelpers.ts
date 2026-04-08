import type {ComponentState, Tile} from '../types';
import {Direction, DIRECTION_ORDER, getNeighborPosition, getOppositeDirection} from './direction';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';

/**
 * Returns the two connected directions for an HV pump, ordered as [inlet, outlet].
 * Inlet is the direction stored in state.hvPumpInletDirection (set when the first
 * connection was made). Returns null if the pump does not have exactly 2 connections.
 */
export const getHvPumpDirections = (
    tile: Tile,
    grid: Tile[][],
    row: number,
    col: number,
): {inlet: Direction; outlet: Direction} | null => {
    const connectedDirs = DIRECTION_ORDER.filter(dir => {
        if (!tile.connections[dir]) return false;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
        const neighbor = grid[nRow]?.[nCol];
        return neighbor?.component && neighbor.connections[getOppositeDirection(dir)];
    });

    if (connectedDirs.length !== 2) return null;

    const storedInlet = tile.state.hvPumpInletDirection;
    const inlet = (storedInlet && connectedDirs.includes(storedInlet))
        ? storedInlet
        : connectedDirs[0];
    const outlet = connectedDirs.find(d => d !== inlet) ?? connectedDirs[1];

    return {inlet, outlet};
};

/**
 * Returns the vacuum state for one side of an HV pump.
 *
 * Reads from `state.vacuumSides` (populated by the simulation) when available.
 * Falls back to neighbor-peeking for backward compatibility / edge cases.
 */
export const getHvPumpSideVacuum = (
    grid: Tile[][],
    row: number,
    col: number,
    direction: Direction,
): ComponentState['vacuum'] => {
    // Prefer the simulation-populated vacuumSides
    const tile = grid[row]?.[col];
    const fromSides = tile?.state.vacuumSides?.[direction];
    if (fromSides) return fromSides;

    // Fallback: neighbor peek (only needed if vacuumSides hasn't been set yet)
    const {row: nRow, col: nCol} = getNeighborPosition(row, col, direction);
    const neighbor = grid[nRow]?.[nCol];
    if (!neighbor?.component) return VACUUM_STATES.Undefined;
    if (!neighbor.connections[getOppositeDirection(direction)]) return VACUUM_STATES.Undefined;
    return neighbor.state.vacuum;
};

/**
 * Returns segments for the HV pump split-badge visualization.
 *
 * Critically: segments are returned in DIRECTION_ORDER (LEFT, UP, DOWN, RIGHT),
 * exactly like getValveSegments — so getValveSplitAxis works correctly to determine
 * horizontal vs vertical split. The isInlet flag is metadata only and does not
 * affect ordering.
 */
export const getHvPumpSegments = (
    grid: Tile[][],
    tile: Tile,
    row: number,
    col: number,
): {direction: Direction; vacuum: ComponentState['vacuum']; isInlet: boolean}[] => {
    const dirs = getHvPumpDirections(tile, grid, row, col);
    if (!dirs) return [];

    const connectedDirs = DIRECTION_ORDER.filter(dir => {
        if (!tile.connections[dir]) return false;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
        const neighbor = grid[nRow]?.[nCol];
        return neighbor?.component && neighbor.connections[getOppositeDirection(dir)];
    });

    if (connectedDirs.length !== 2) return [];

    return connectedDirs.map(direction => ({
        direction,
        vacuum: getHvPumpSideVacuum(grid, row, col, direction),
        isInlet: direction === dirs.inlet,
    }));
};

/** Maps a Direction to an arrow character for UI display. */
export const directionArrow = (dir: Direction): string => {
    if (dir === 'UP') return '↑';
    if (dir === 'DOWN') return '↓';
    if (dir === 'LEFT') return '←';
    return '→';
};

/**
 * For a given tile at (row, col), checks each of its directions to see if the
 * neighbor there is an HV pump whose inlet points back toward this tile.
 * If so, returns a pipe-width override for that direction so the connection stub
 * is rendered at the same wider width as the HV pump's inlet stub — matching visually.
 */
export const getIncomingHvPumpInletDirections = (
    grid: Tile[][],
    row: number,
    col: number,
    inletPipeWidth: number,
): Partial<Record<Direction, number>> => {
    const overrides: Partial<Record<Direction, number>> = {};
    const directions: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

    for (const dir of directions) {
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, dir);
        const neighbor = grid[nRow]?.[nCol];
        if (!neighbor?.component || neighbor.component.id !== 'hv-pump') continue;

        const opposite = getOppositeDirection(dir);
        if (!neighbor.connections[opposite]) continue;

        const neighborDirs = getHvPumpDirections(neighbor, grid, nRow, nCol);
        if (!neighborDirs) continue;

        if (neighborDirs.inlet === opposite) {
            overrides[dir] = inletPipeWidth;
        }
    }

    return overrides;
};