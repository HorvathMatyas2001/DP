import {Grid} from '../../types';
import {TilePosition} from '../../utils/graphTraversal.ts';

export const VACUUM_STATES = {
    HIGH_VACUUM: 'vacuum',
    FORE_VACUUM: 'forevacuum',
    AIR: 'air',
    Undefined: 'undefined'
} as const;

export type VacuumState = (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES];

export const getPumpVacuumLevel = (componentId?: string): VacuumState =>
    (componentId === 'fore-vacuum' || componentId === 'pumping-stand')
        ? VACUUM_STATES.FORE_VACUUM
        : VACUUM_STATES.HIGH_VACUUM;

export const applySafePumpVacuum = (
    grid: Grid,
    connectedTiles: TilePosition[],
    componentId?: string,
): void => {
    const vacuumLevel = getPumpVacuumLevel(componentId);
    connectedTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = vacuumLevel;
    });
};

export const applyUnsafeVacuum = (grid: Grid, connectedTiles: TilePosition[]): void => {
    connectedTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = VACUUM_STATES.Undefined;
    });
};

export const applyVentingVacuum = (grid: Grid, connectedTiles: TilePosition[]): void => {
    connectedTiles.forEach(({row, col}) => {
        grid[row][col].state.vacuum = VACUUM_STATES.AIR;
    });
};