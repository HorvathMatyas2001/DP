import { Grid,} from '../types';

export interface SimulationError {
    row: number;
    col: number;
    message: string;
}

export interface SimulationResult {
    updatedGrid: Grid;
    errors: SimulationError[];
}

/**
 * Get all connected tiles starting from a specific position
 */
const getConnectedTiles = (
    grid: Grid,
    startRow: number,
    startCol: number,
    visited: Set<string> = new Set()
): { row: number; col: number }[] => {
    const key = `${startRow},${startCol}`;

    if (visited.has(key)) return [];
    visited.add(key);

    const tile = grid[startRow]?.[startCol];
    if (!tile || !tile.component) return [];

    const connected: { row: number; col: number }[] = [{ row: startRow, col: startCol }];

    // Check all four directions
    if (tile.connections.UP && startRow > 0) {
        const upTile = grid[startRow - 1][startCol];
        if (upTile.connections.DOWN) {
            connected.push(...getConnectedTiles(grid, startRow - 1, startCol, visited));
        }
    }

    if (tile.connections.DOWN && startRow < grid.length - 1) {
        const downTile = grid[startRow + 1][startCol];
        if (downTile.connections.UP) {
            connected.push(...getConnectedTiles(grid, startRow + 1, startCol, visited));
        }
    }

    if (tile.connections.LEFT && startCol > 0) {
        const leftTile = grid[startRow][startCol - 1];
        if (leftTile.connections.RIGHT) {
            connected.push(...getConnectedTiles(grid, startRow, startCol - 1, visited));
        }
    }

    if (tile.connections.RIGHT && startCol < grid[0].length - 1) {
        const rightTile = grid[startRow][startCol + 1];
        if (rightTile.connections.LEFT) {
            connected.push(...getConnectedTiles(grid, startRow, startCol + 1, visited));
        }
    }

    return connected;
};

/**
 * Check if there's an open venting valve in the connected system
 */
const hasOpenVentingValve = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): { found: boolean; position?: { row: number; col: number } } => {
    for (const { row, col } of connectedTiles) {
        const tile = grid[row][col];
        if (tile.component?.id === 'venting-valve' && tile.state.control === 'open') {
            return { found: true, position: { row, col } };
        }
    }
    return { found: false };
};

/**
 * Check if there's an active pump in the connected system
 */
const hasActivePump = (
    grid: Grid,
    connectedTiles: { row: number; col: number }[]
): { found: boolean; position?: { row: number; col: number } } => {
    for (const { row, col } of connectedTiles) {
        const tile = grid[row][col];
        if (['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(tile.component?.id || '') &&
            tile.state.control === 'on') {
            return { found: true, position: { row, col } };
        }
    }
    return { found: false };
};

/**
 * Activate a pump - changes all connected components to vacuum
 */
export const activatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const errors: SimulationError[] = [];
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    const tile = newGrid[row][col];

    // Validate it's a pump
    if (!['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(tile.component?.id || '')) {
        return { updatedGrid: grid, errors };
    }

    // Get all connected tiles
    const connectedTiles = getConnectedTiles(newGrid, row, col);

    // Check for open venting valve BEFORE activating
    const ventingValveCheck = hasOpenVentingValve(newGrid, connectedTiles);
    if (ventingValveCheck.found && ventingValveCheck.position) {
        errors.push({
            row: ventingValveCheck.position.row,
            col: ventingValveCheck.position.col,
            message: 'Cannot activate pump: Open venting valve detected in connected system'
        });
        errors.push({
            row,
            col,
            message: 'Cannot activate: Open venting valve in system'
        });
        return { updatedGrid: grid, errors };
    }

    // Turn on the pump
    newGrid[row][col].state.control = 'on';

    // Set all connected components to the pump's vacuum level
    const vacuumLevel = tile.component?.id === 'fore-vacuum' ? 'forevacuum' : 'vacuum';

    for (const { row: r, col: c } of connectedTiles) {
        newGrid[r][c].state.vacuum = vacuumLevel;
    }

    return { updatedGrid: newGrid, errors };
};

/**
 * Deactivate a pump
 */
export const deactivatePump = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    // Turn off the pump
    newGrid[row][col].state.control = 'off';

    // Note: We don't automatically change vacuum state when deactivating
    // The system stays in vacuum until venting valve is opened

    return { updatedGrid: newGrid, errors: [] };
};

/**
 * Open a venting valve - changes all connected components to air
 */
export const openVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const errors: SimulationError[] = [];
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    const tile = newGrid[row][col];

    // Validate it's a venting valve
    if (tile.component?.id !== 'venting-valve') {
        return { updatedGrid: grid, errors };
    }

    // Get all connected tiles
    const connectedTiles = getConnectedTiles(newGrid, row, col);

    // Check for active pump BEFORE opening
    const pumpCheck = hasActivePump(newGrid, connectedTiles);
    if (pumpCheck.found && pumpCheck.position) {
        errors.push({
            row: pumpCheck.position.row,
            col: pumpCheck.position.col,
            message: 'Cannot open venting valve: Active pump detected in connected system'
        });
        errors.push({
            row,
            col,
            message: 'Cannot open: Active pump in system'
        });
        return { updatedGrid: grid, errors };
    }

    // Open the venting valve
    newGrid[row][col].state.control = 'open';

    // Set all connected components to air
    for (const { row: r, col: c } of connectedTiles) {
        newGrid[r][c].state.vacuum = 'air';
    }

    return { updatedGrid: newGrid, errors };
};

/**
 * Close a venting valve
 */
export const closeVentingValve = (
    grid: Grid,
    row: number,
    col: number
): SimulationResult => {
    const newGrid = grid.map(r => r.map(t => ({
        ...t,
        connections: { ...t.connections },
        state: { ...t.state }
    })));

    // Close the venting valve
    newGrid[row][col].state.control = 'closed';

    return { updatedGrid: newGrid, errors: [] };
};

/**
 * Get all current errors in the grid
 */
export const validateGrid = (grid: Grid): SimulationError[] => {
    const errors: SimulationError[] = [];

    grid.forEach((row, rowIndex) => {
        row.forEach((tile, colIndex) => {
            if (!tile.component) return;

            // Check for active pumps with open venting valves
            if (['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(tile.component.id) &&
                tile.state.control === 'on') {
                const connectedTiles = getConnectedTiles(grid, rowIndex, colIndex);
                const ventingCheck = hasOpenVentingValve(grid, connectedTiles);

                if (ventingCheck.found) {
                    errors.push({
                        row: rowIndex,
                        col: colIndex,
                        message: 'Active pump with open venting valve in system'
                    });
                }
            }

            // Check for open venting valves with active pumps
            if (tile.component.id === 'venting-valve' && tile.state.control === 'open') {
                const connectedTiles = getConnectedTiles(grid, rowIndex, colIndex);
                const pumpCheck = hasActivePump(grid, connectedTiles);

                if (pumpCheck.found) {
                    errors.push({
                        row: rowIndex,
                        col: colIndex,
                        message: 'Open venting valve with active pump in system'
                    });
                }
            }
        });
    });

    return errors;
};
