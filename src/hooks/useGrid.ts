import {useCallback, useState} from 'react';
import {Grid, GridSize, Tile, Component, TilePosition} from '../types';
import {createEmptyGrid, createEmptyTile} from '../utils/gridHelpers';
import {DIMENSION_LIMITS} from '../utils/constants';
import {
    disconnectTile as disconnectTileHelper,
    connectTiles as connectTilesHelper,
    getConnectionCount,
    getDirectionBetween,
} from '../utils/connectionHelpers';
import {
    activatePump,
    closeVentingValve,
    deactivatePump,
    openVentingValve,
    recalculateSimulationState
} from '../services/simulationService';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';
import {getDefaultControlState} from '../utils/componentStateHelpers';
import {isHvPump, isPump, isValve, isVentingValve} from '../utils/componentMetadata';
import {getHvPumpDirections} from '../utils/hvPumpHelpers';

export const useGrid = (initialRows: number = 8, initialCols: number = 8) => {
    const [gridSize, setGridSize] = useState<GridSize>({rows: initialRows, cols: initialCols});
    const [grid, setGrid] = useState<Grid>(createEmptyGrid(initialRows, initialCols));
    const [dragStart, setDragStart] = useState<TilePosition | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [lastControlChange, setLastControlChange] = useState<TilePosition | null>(null);

    const clearGrid = useCallback(() => {
        setGrid(createEmptyGrid(gridSize.rows, gridSize.cols));
    }, [gridSize.rows, gridSize.cols]);

    const resetGrid = useCallback((rows: number, cols: number) => {
        setGridSize({rows, cols});
        setGrid(createEmptyGrid(rows, cols));
    }, []);

    const cloneTileForMutation = useCallback((tile: Tile): Tile => ({
        ...tile,
        connections: {...tile.connections},
        state: {...tile.state}
    }), []);

    const placeComponent = useCallback((row: number, col: number, component: Component | null) => {
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));

        // Check if trying to place the same component
        if (newGrid[row][col].component?.id === component?.id) {
            return false;
        }

        disconnectTileHelper(row, col, newGrid, gridSize);
        newGrid[row][col].component = component;
        newGrid[row][col].state = {vacuum: VACUUM_STATES.AIR, control: getDefaultControlState(component)};
        setGrid(recalculateSimulationState(newGrid));
        setLastControlChange(null);
        return true;
    }, [grid, gridSize, cloneTileForMutation]);

    /**
     * After a connection is toggled, assign or clear the HV pump inlet direction
     * for any HV pump tile at either end of the connection.
     */
    const updateHvPumpInletForConnection = useCallback((
        newGrid: Grid,
        oldGrid: Grid,
        r1: number,
        c1: number,
        r2: number,
        c2: number,
    ): void => {
        const endpoints: [number, number, number, number][] = [
            [r1, c1, r2, c2],
            [r2, c2, r1, c1],
        ];

        for (const [pr, pc, nr, nc] of endpoints) {
            const tile = newGrid[pr][pc];
            if (!isHvPump(tile.component?.id)) continue;

            const oldCount = getConnectionCount(oldGrid[pr][pc]);
            const newCount = getConnectionCount(tile);

            if (oldCount === 0 && newCount === 1) {
                // First connection added — assign this direction as inlet
                const inletDir = getDirectionBetween(pr, pc, nr, nc);
                newGrid[pr][pc].state = {...tile.state, hvPumpInletDirection: inletDir};
            } else if (newCount < oldCount) {
                // A connection was removed — if the stored inlet direction is now gone, clear it
                const currentInlet = tile.state.hvPumpInletDirection;
                if (currentInlet && !tile.connections[currentInlet]) {
                    newGrid[pr][pc].state = {...tile.state, hvPumpInletDirection: null};
                }
            }
        }
    }, []);

    const toggleConnection = useCallback((startRow: number, startCol: number, endRow: number, endCol: number) => {
        const newGrid = connectTilesHelper(startRow, startCol, endRow, endCol, grid);
        if (newGrid) {
            updateHvPumpInletForConnection(newGrid, grid, startRow, startCol, endRow, endCol);
            setGrid(recalculateSimulationState(newGrid));
            setLastControlChange(null);
            return true;
        }
        return false;
    }, [grid, updateHvPumpInletForConnection]);

    const updateTileState = useCallback((row: number, col: number, updates: Partial<Tile['state']>) => {
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        newGrid[row][col].state = {...newGrid[row][col].state, ...updates};
        setGrid(newGrid);
    }, [grid, cloneTileForMutation]);

    /**
     * Swaps the inlet and outlet directions for an HV pump.
     * Called from the InfoPanel swap button.
     */
    const swapHvPumpInlet = useCallback((row: number, col: number): boolean => {
        const tile = grid[row][col];
        if (!isHvPump(tile.component?.id)) return false;

        const dirs = getHvPumpDirections(tile, grid, row, col);
        if (!dirs) return false;

        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        // Swap: make the current outlet the new inlet
        newGrid[row][col].state = {...tile.state, hvPumpInletDirection: dirs.outlet};
        setGrid(recalculateSimulationState(newGrid));
        setLastControlChange(null);
        return true;
    }, [grid, cloneTileForMutation]);

    const toggleControl = useCallback((row: number, col: number): boolean => {
        const tile = grid[row][col];
        if (!tile.component) return false;

        const componentId = tile.component.id;

        // Handle pumps
        if (isPump(componentId)) {
            if (tile.state.control === 'off') {
                // Activating pump
                const result = activatePump(grid, row, col);
                setGrid(result.updatedGrid);
                setLastControlChange({row, col});
                return true;
            } else {
                // Deactivating pump
                const result = deactivatePump(grid, row, col);
                setGrid(result.updatedGrid);
                setLastControlChange({row, col});
                return true;
            }
        }

        // Handle valves
        if (isValve(componentId)) {
            if (isVentingValve(componentId)) {
                if (tile.state.control === 'closed') {
                    const result = openVentingValve(grid, row, col);
                    setGrid(result.updatedGrid);
                    setLastControlChange({row, col});
                    return true;
                }
                const result = closeVentingValve(grid, row, col);
                setGrid(result.updatedGrid);
                setLastControlChange({row, col});
                return true;
            }

            const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
            newGrid[row][col].state.control = tile.state.control === 'open' ? 'closed' : 'open';
            setGrid(recalculateSimulationState(newGrid));
            setLastControlChange({row, col});
            return true;
        }

        return false;
    }, [grid, cloneTileForMutation]);

    // ─── Grid resize helpers ──────────────────────────────────────────────────

    const addColumnLeft = useCallback((): boolean => {
        if (gridSize.cols >= DIMENSION_LIMITS.X_MAX) return false;
        const newGrid = grid.map(row => [createEmptyTile(), ...row]);
        setGrid(newGrid);
        setGridSize({rows: gridSize.rows, cols: gridSize.cols + 1});
        return true;
    }, [grid, gridSize.rows, gridSize.cols]);

    const addColumnRight = useCallback((): boolean => {
        if (gridSize.cols >= DIMENSION_LIMITS.X_MAX) return false;
        const newGrid = grid.map(row => [...row, createEmptyTile()]);
        setGrid(newGrid);
        setGridSize({rows: gridSize.rows, cols: gridSize.cols + 1});
        return true;
    }, [grid, gridSize.rows, gridSize.cols]);

    const addRowTop = useCallback((): boolean => {
        if (gridSize.rows >= DIMENSION_LIMITS.Y_MAX) return false;
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        setGrid([newRow, ...grid]);
        setGridSize({rows: gridSize.rows + 1, cols: gridSize.cols});
        return true;
    }, [grid, gridSize.rows, gridSize.cols]);

    const addRowBottom = useCallback((): boolean => {
        if (gridSize.rows >= DIMENSION_LIMITS.Y_MAX) return false;
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        setGrid([...grid, newRow]);
        setGridSize({rows: gridSize.rows + 1, cols: gridSize.cols});
        return true;
    }, [grid, gridSize.rows, gridSize.cols]);

    const removeColumnLeft = useCallback((): boolean => {
        if (gridSize.cols <= DIMENSION_LIMITS.X_MIN) return false;
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        newGrid.forEach(rowTiles => {
            rowTiles[0].connections.RIGHT = false;
            if (rowTiles[1]) rowTiles[1].connections.LEFT = false;
        });
        setGrid(newGrid.map(rowTiles => rowTiles.slice(1)));
        setGridSize({rows: gridSize.rows, cols: gridSize.cols - 1});
        return true;
    }, [grid, gridSize.rows, gridSize.cols, cloneTileForMutation]);

    const removeColumnRight = useCallback((): boolean => {
        if (gridSize.cols <= DIMENSION_LIMITS.X_MIN) return false;
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        const lastCol = gridSize.cols - 1;
        newGrid.forEach(rowTiles => {
            rowTiles[lastCol].connections.LEFT = false;
            if (rowTiles[lastCol - 1]) rowTiles[lastCol - 1].connections.RIGHT = false;
        });
        setGrid(newGrid.map(rowTiles => rowTiles.slice(0, -1)));
        setGridSize({rows: gridSize.rows, cols: gridSize.cols - 1});
        return true;
    }, [grid, gridSize.rows, gridSize.cols, cloneTileForMutation]);

    const removeRowTop = useCallback((): boolean => {
        if (gridSize.rows <= DIMENSION_LIMITS.Y_MIN) return false;
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        newGrid[0].forEach(tile => { tile.connections.DOWN = false; });
        if (newGrid[1]) newGrid[1].forEach(tile => { tile.connections.UP = false; });
        setGrid(newGrid.slice(1));
        setGridSize({rows: gridSize.rows - 1, cols: gridSize.cols});
        return true;
    }, [grid, gridSize.rows, gridSize.cols, cloneTileForMutation]);

    const removeRowBottom = useCallback((): boolean => {
        if (gridSize.rows <= DIMENSION_LIMITS.Y_MIN) return false;
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        const lastRow = gridSize.rows - 1;
        newGrid[lastRow].forEach(tile => { tile.connections.UP = false; });
        if (newGrid[lastRow - 1]) newGrid[lastRow - 1].forEach(tile => { tile.connections.DOWN = false; });
        setGrid(newGrid.slice(0, -1));
        setGridSize({rows: gridSize.rows - 1, cols: gridSize.cols});
        return true;
    }, [grid, gridSize.rows, gridSize.cols, cloneTileForMutation]);

    return {
        grid,
        setGrid,
        gridSize,
        setGridSize,
        clearGrid,
        resetGrid,
        placeComponent,
        toggleConnection,
        updateTileState,
        addColumnLeft,
        addColumnRight,
        addRowTop,
        addRowBottom,
        removeColumnLeft,
        removeColumnRight,
        removeRowTop,
        removeRowBottom,
        dragStart,
        setDragStart,
        isDragging,
        setIsDragging,
        lastControlChange,
        toggleControl,
        swapHvPumpInlet,
    };
};