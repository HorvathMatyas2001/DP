import type {ComponentState, Tile} from '../types';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';
import {Direction, DIRECTION_ORDER, getNeighborPosition, getOppositeDirection} from './direction';

const getValveSideVacuum = (
    grid: Tile[][],
    row: number,
    col: number,
    direction: Direction
): ComponentState['vacuum'] => {
    const {row: neighborRow, col: neighborCol} = getNeighborPosition(row, col, direction);
    const neighborTile = grid[neighborRow]?.[neighborCol];

    if (!neighborTile?.component) {
        return VACUUM_STATES.Undefined;
    }

    if (!neighborTile.connections[getOppositeDirection(direction)]) {
        return VACUUM_STATES.Undefined;
    }

    return neighborTile.state.vacuum;
};

export const getValveSegments = (
    grid: Tile[][],
    tile: Tile,
    row: number,
    col: number
): {direction: Direction; vacuum: ComponentState['vacuum']}[] => {
    const connectedDirections = DIRECTION_ORDER.filter((direction) => {
        if (!tile.connections[direction]) return false;
        // Verify the neighbor exists and has a reciprocal connection back
        const {row: nRow, col: nCol} = getNeighborPosition(row, col, direction);
        const neighbor = grid[nRow]?.[nCol];
        return neighbor?.component && neighbor.connections[getOppositeDirection(direction)];
    });

    // Only show vacuum states when there are exactly 2 connections — no more, no less
    if (connectedDirections.length !== 2) return [];

    return connectedDirections.map((direction) => ({
        direction,
        vacuum: getValveSideVacuum(grid, row, col, direction)
    }));
};

export const getValveSplitAxis = (
    segments: {direction: Direction; vacuum: ComponentState['vacuum']}[]
): 'horizontal' | 'vertical' => {
    const directions = segments.map(({direction}) => direction);
    const isVertical = directions.every((direction) => direction === 'UP' || direction === 'DOWN');
    return isVertical ? 'vertical' : 'horizontal';
};