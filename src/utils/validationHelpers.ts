import {Tile, TileStatus} from '../types';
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