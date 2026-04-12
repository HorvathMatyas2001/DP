import {Grid, TilePosition} from '../types';
import {isHvPump, isValve, isVentingValve} from './componentMetadata';
import {Direction, DIRECTION_MAP} from './direction';

export type {TilePosition} from '../types';

/**
 * Flow modes for traversal:
 *
 * - 'pump':  Standard traversal. Closed valves block, closed venting valves
 *            pass, HV pumps pass (they're transparent to air & forevacuum).
 *
 * - 'vent':  Venting valve mode. Closed venting valves block.
 *            HV pumps pass.
 *
 * - 'hv_barrier': Like 'pump' but HV pumps block traversal. Used when we
 *                 need to find the tiles on ONE side of an HV pump without
 *                 crossing through it. This is the key to preventing
 *                 HIGH_VACUUM from leaking to the outlet side.
 */
export type FlowMode = 'pump' | 'vent' | 'hv_barrier';

export const createPositionKey = (row: number, col: number): string => `${row},${col}`;
export const createTileKey = ({row, col}: TilePosition): string => createPositionKey(row, col);

export const isTilePassable = (grid: Grid, row: number, col: number, mode: FlowMode): boolean => {
    const tile = grid[row]?.[col];
    if (!tile?.component) return false;

    // In hv_barrier mode, HV pumps block traversal.
    // This prevents vacuum from crossing through the pump.
    if (mode === 'hv_barrier' && isHvPump(tile.component.id)) return false;

    // HV pumps are transparent in 'pump' and 'vent' modes — air and
    // forevacuum flow through them freely, just like a pipe.

    if (!isValve(tile.component.id)) return true;
    if (isVentingValve(tile.component.id)) {
        return mode === 'pump' || mode === 'hv_barrier' ? true : tile.state.control === 'open';
    }
    return tile.state.control === 'open';
};

export const getConnectedNeighbors = (grid: Grid, row: number, col: number): TilePosition[] => {
    const tile = grid[row]?.[col];
    if (!tile?.component) return [];

    return (Object.keys(DIRECTION_MAP) as Direction[])
        .filter(direction => tile.connections[direction])
        .flatMap(direction => {
            const {rowOffset, colOffset, opposite} = DIRECTION_MAP[direction];
            const nRow = row + rowOffset;
            const nCol = col + colOffset;
            const neighbor = grid[nRow]?.[nCol];
            if (!neighbor?.component || !neighbor.connections[opposite]) return [];
            return [{row: nRow, col: nCol}];
        });
};

export const getConnectedTiles = (
    grid: Grid,
    startRow: number,
    startCol: number,
    visited: Set<string> = new Set(),
    mode: FlowMode = 'pump',
): TilePosition[] => {
    const key = createPositionKey(startRow, startCol);
    if (visited.has(key)) return [];
    visited.add(key);
    if (!isTilePassable(grid, startRow, startCol, mode)) return [];

    const tile = grid[startRow][startCol];
    const connected: TilePosition[] = [{row: startRow, col: startCol}];

    for (const direction of Object.keys(DIRECTION_MAP) as Direction[]) {
        if (!tile.connections[direction]) continue;
        const {rowOffset, colOffset, opposite} = DIRECTION_MAP[direction];
        const nRow = startRow + rowOffset;
        const nCol = startCol + colOffset;
        const neighbor = grid[nRow]?.[nCol];
        if (!neighbor?.connections[opposite]) continue;
        if (!isTilePassable(grid, nRow, nCol, mode)) continue;
        connected.push(...getConnectedTiles(grid, nRow, nCol, visited, mode));
    }

    return connected;
};

export const getConnectedTilesExcluding = (
    grid: Grid,
    startRow: number,
    startCol: number,
    blockedKey: string,
    visited: Set<string> = new Set(),
    mode: FlowMode = 'pump',
): TilePosition[] => {
    const key = createPositionKey(startRow, startCol);
    if (key === blockedKey || visited.has(key)) return [];
    visited.add(key);
    if (!isTilePassable(grid, startRow, startCol, mode)) return [];

    const tile = grid[startRow][startCol];
    const connected: TilePosition[] = [{row: startRow, col: startCol}];

    for (const direction of Object.keys(DIRECTION_MAP) as Direction[]) {
        if (!tile.connections[direction]) continue;
        const {rowOffset, colOffset, opposite} = DIRECTION_MAP[direction];
        const nRow = startRow + rowOffset;
        const nCol = startCol + colOffset;
        const neighbor = grid[nRow]?.[nCol];
        if (!neighbor?.connections[opposite]) continue;
        if (!isTilePassable(grid, nRow, nCol, mode)) continue;
        connected.push(...getConnectedTilesExcluding(grid, nRow, nCol, blockedKey, visited, mode));
    }

    return connected;
};

export const findConnectedSystems = (
    grid: Grid,
    mode: FlowMode = 'pump',
): Map<string, TilePosition[]> => {
    const visited = new Set<string>();
    const systems = new Map<string, TilePosition[]>();

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;
            const key = createPositionKey(rowIndex, colIndex);
            if (visited.has(key)) return;

            const tiles = getConnectedTiles(grid, rowIndex, colIndex, new Set(), mode);
            if (tiles.length === 0) return;

            tiles.forEach(({row: r, col: c}) => visited.add(createPositionKey(r, c)));
            systems.set(key, tiles);
        });
    });

    return systems;
};