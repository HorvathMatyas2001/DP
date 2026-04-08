import type {ComponentState, Tile} from '../types';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';
import {Direction, DIRECTION_ORDER, getNeighborPosition, getOppositeDirection} from './direction';

export const getValveSegments = (
    grid: Tile[][],
    tile: Tile,
    row: number,
    col: number
): {direction: Direction; vacuum: ComponentState['vacuum']}[] => {
    const connectedDirections = DIRECTION_ORDER.filter((direction) => {
        if (!tile.connections[direction]) return false;
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, direction);
        const neighbor = grid[nRow]?.[nCol];
        return neighbor?.component && neighbor.connections[getOppositeDirection(direction)];
    });

    if (connectedDirections.length !== 2) return [];

    // Read directly from vacuumSides (populated by the simulation).
    // No more neighbor-peeking — the simulation is the single source of truth.
    const sides = tile.state.vacuumSides;

    return connectedDirections.map((direction) => ({
        direction,
        vacuum: sides?.[direction] ?? VACUUM_STATES.Undefined,
    }));
};

export const getValveSplitAxis = (
    segments: {direction: Direction; vacuum: ComponentState['vacuum']}[]
): 'horizontal' | 'vertical' => {
    const directions = segments.map(({direction}) => direction);
    const isVertical = directions.every((direction) => direction === 'UP' || direction === 'DOWN');
    return isVertical ? 'vertical' : 'horizontal';
};