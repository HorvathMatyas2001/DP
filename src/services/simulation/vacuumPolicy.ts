import {Grid, TilePosition} from '../../types';

export const VACUUM_STATES = {
    HIGH_VACUUM: 'vacuum',
    FORE_VACUUM: 'forevacuum',
    AIR: 'air',
    Undefined: 'undefined',
} as const;

export type VacuumState = (typeof VACUUM_STATES)[keyof typeof VACUUM_STATES];

/**
 * Persistence priority — higher value means "stronger" vacuum that wins
 * when multiple states meet (e.g. when picking the strongest vacuum in a
 * system with no active pump, or when resolving mixed pressures).
 *   AIR < FORE_VACUUM < HIGH_VACUUM < Undefined
 */
export const VACUUM_PERSISTENCE_PRIORITY: Record<VacuumState, number> = {
    [VACUUM_STATES.AIR]:         0,
    [VACUUM_STATES.FORE_VACUUM]: 1,
    [VACUUM_STATES.HIGH_VACUUM]: 2,
    [VACUUM_STATES.Undefined]:   3,
};

/** Null-safe accessor: treats null/undefined as AIR. */
export const asVacuumState = (vacuum: VacuumState | null | undefined): VacuumState =>
    vacuum ?? VACUUM_STATES.AIR;

/** Returns the vacuum level a running pump produces. */
export const getPumpVacuumLevel = (componentId?: string): VacuumState =>
    componentId === 'fore-vacuum' ? VACUUM_STATES.FORE_VACUUM : VACUUM_STATES.HIGH_VACUUM;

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