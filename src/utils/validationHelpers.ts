import { Tile, TileStatus, Grid } from '../types';
import { getConnectionCount } from './connectionHelpers';
import { validateGrid } from '../services/simulationService';

export const createErrorLookupKey = (row: number, col: number): string => `${row}-${col}`;

export const getTileStatus = (tile: Tile, row: number, col: number, errorLookup: Set<string>): TileStatus => {    if (!tile.component) {
        return { hasWarning: false, hasError: false };
    }

    const connectionCount = getConnectionCount(tile);
    const component = tile.component;

    const hasWarning =
        connectionCount < component.minConnections ||
        connectionCount > component.maxConnections;

    const hasError = errorLookup.has(createErrorLookupKey(row, col));

    return { hasWarning, hasError };
};

export const getTileErrors = (row: number, col: number, grid: Grid): string[] => {
    const gridErrors = validateGrid(grid);
    return gridErrors
        .filter(error => error.row === row && error.col === col)
        .map(error => error.message);
};