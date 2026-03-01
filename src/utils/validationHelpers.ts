import { Tile, TileStatus, Grid } from '../types';
import { getConnectionCount } from './connectionHelpers';
import { validateGrid } from '../services/simulationService';

export const getTileStatus = (tile: Tile, row: number, col: number, grid: Grid): TileStatus => {
    if (!tile.component) {
        return { hasWarning: false, hasError: false };
    }

    const connectionCount = getConnectionCount(tile);
    const component = tile.component;

    const hasWarning =
        connectionCount < component.minConnections ||
        connectionCount > component.maxConnections;

    // Check for simulation errors
    const gridErrors = validateGrid(grid);
    const hasError = gridErrors.some(error => error.row === row && error.col === col);

    return { hasWarning, hasError };
};

export const getTileErrors = (row: number, col: number, grid: Grid): string[] => {
    const gridErrors = validateGrid(grid);
    return gridErrors
        .filter(error => error.row === row && error.col === col)
        .map(error => error.message);
};