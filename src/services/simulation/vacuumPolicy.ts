import { Grid } from '../../types';

export const VACUUM_STATES = {
    HIGH_VACUUM: 'vacuum',
    FORE_VACUUM: 'forevacuum',
    AIR: 'air',
    Undefined: 'undefined'
} as const;

export type VacuumState = (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES];

type ConnectedTile = { row: number; col: number };

export const getPumpVacuumLevel = (componentId?: string) => (
    componentId === 'fore-vacuum' ? VACUUM_STATES.FORE_VACUUM : VACUUM_STATES.HIGH_VACUUM
);

export const applySafePumpVacuum = (
    grid: Grid,
    connectedTiles: ConnectedTile[],
    componentId?: string
) => {
    const vacuumLevel = getPumpVacuumLevel(componentId);

    connectedTiles.forEach(({ row, col }) => {
        grid[row][col].state.vacuum = vacuumLevel;
    });
};

export const applyUnsafeVacuum = (
    grid: Grid,
    connectedTiles: ConnectedTile[]
) => {
    connectedTiles.forEach(({ row, col }) => {
        grid[row][col].state.vacuum = VACUUM_STATES.Undefined;
    });
};

export const applyVentingVacuum = (
    grid: Grid,
    connectedTiles: ConnectedTile[]
) => {
    connectedTiles.forEach(({ row, col }) => {
        grid[row][col].state.vacuum = VACUUM_STATES.AIR;
    });
};