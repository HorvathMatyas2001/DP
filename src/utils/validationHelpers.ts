import {Grid, Tile, TileStatus} from '../types';
import {getConnectionCount} from './connectionHelpers';
import {SimulationError} from '../services/simulationService';

export type ValidationErrorMap = Map<string, SimulationError[]>;

export const createErrorLookupKey = (row: number, col: number): string => `${row},${col}`;

export const createValidationErrorMap = (errors: SimulationError[]): ValidationErrorMap => {
    const errorMap: ValidationErrorMap = new Map();

    errors.forEach((error) => {
        const key = createErrorLookupKey(error.row, error.col);
        const existingErrors = errorMap.get(key);

        if (existingErrors) {
            existingErrors.push(error);
            return;
        }

        errorMap.set(key, [error]);
    });

    return errorMap;
};

export const getTileStatus = (tile: Tile, row: number, col: number, errorLookup: ValidationErrorMap): TileStatus => {
    if (!tile.component) {
        return {hasWarning: false, hasError: false};
    }

    const connectionCount = getConnectionCount(tile);
    const component = tile.component;

    const hasConnectionWarning =
        connectionCount < component.minConnections ||
        connectionCount > component.maxConnections;

    const tileErrors = errorLookup.get(createErrorLookupKey(row, col)) ?? [];

    const hasError = tileErrors.some(e => e.severity === 'error');
    const hasWarning = hasConnectionWarning || tileErrors.some(e => e.severity === 'warning');

    return {hasWarning, hasError};
};

// Returns full SimulationError objects (with severity) for a tile position
export const getTileErrors = (row: number, col: number, errorLookup: ValidationErrorMap): SimulationError[] => {
    return errorLookup.get(createErrorLookupKey(row, col)) ?? [];
};

/**
 * Returns true if any component on the grid has a warning or error that would
 * block the simulation from running. This includes:
 * - Connection count violations (too few / too many connections)
 * - Any simulation-level warnings or errors in the errorLookup
 */
export const hasGridBlockers = (grid: Grid, errorLookup: ValidationErrorMap): boolean => {
    for (let rowIndex = 0; rowIndex < grid.length; rowIndex++) {
        for (let colIndex = 0; colIndex < grid[rowIndex].length; colIndex++) {
            const tile = grid[rowIndex][colIndex];
            if (!tile.component) continue;

            const status = getTileStatus(tile, rowIndex, colIndex, errorLookup);
            if (status.hasError || status.hasWarning) return true;
        }
    }
    return false;
};