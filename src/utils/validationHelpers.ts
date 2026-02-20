import { Tile, TileStatus } from '../types';
import { getConnectionCount } from './connectionHelpers';

export const getTileStatus = (tile: Tile): TileStatus => {
    if (!tile.component) {
        return { hasWarning: false, hasError: false };
    }

    const connectionCount = getConnectionCount(tile);
    const component = tile.component;

    const hasWarning =
        connectionCount < component.minConnections ||
        connectionCount > component.maxConnections;

    // Placeholder for future error logic
    const hasError = false;

    return { hasWarning, hasError };
};