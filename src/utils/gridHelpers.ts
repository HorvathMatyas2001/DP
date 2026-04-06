import {Tile, Grid, GridSize} from '../types';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';

export const createEmptyTile = (): Tile => ({
    component: null,
    connections: {UP: false, DOWN: false, LEFT: false, RIGHT: false},
    state: {vacuum: VACUUM_STATES.AIR, control: 'closed'}
});

export const createEmptyGrid = (rows: number, cols: number): Grid => {
    return Array(rows).fill(null).map(() =>
        Array(cols).fill(null).map(() => createEmptyTile())
    );
};

export const cloneGrid = (grid: Grid): Grid =>
    grid.map(row => row.map(tile => ({
        ...tile,
        connections: {...tile.connections},
        state: {...tile.state},
    })));

export const calculateTileSize = (gridSize: GridSize, canvasWidth: number, canvasHeight: number, padding: number, estimatedGap: number) => {
    const availableW = canvasWidth - (padding * 2) - (gridSize.cols * estimatedGap);
    const availableH = canvasHeight - (padding * 2) - (gridSize.rows * estimatedGap);

    const tileWidth = Math.floor(availableW / gridSize.cols);
    const tileHeight = Math.floor(availableH / gridSize.rows);

    return Math.max(20, Math.min(tileWidth, tileHeight));
};