import { useState } from 'react';
import { Grid, GridSize, Tile, Component, TilePosition } from '../types';
import { createEmptyGrid, createEmptyTile } from '../utils/gridHelpers';
import { disconnectTile as disconnectTileHelper, connectTiles as connectTilesHelper } from '../utils/connectionHelpers';
import { activatePump, deactivatePump, openVentingValve, closeVentingValve } from '../services/simulationService';
import { VACUUM_STATES } from '../services/simulation/vacuumPolicy';
import { getDefaultControlState } from '../utils/componentStateHelpers';

export const useGrid = (initialRows: number = 8, initialCols: number = 8) => {
    const [gridSize, setGridSize] = useState<GridSize>({ rows: initialRows, cols: initialCols });
    const [grid, setGrid] = useState<Grid>(createEmptyGrid(initialRows, initialCols));
    const [dragStart, setDragStart] = useState<TilePosition | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const clearGrid = () => {
        setGrid(createEmptyGrid(gridSize.rows, gridSize.cols));
    };

    const resetGrid = (rows: number, cols: number) => {
        setGridSize({ rows, cols });
        setGrid(createEmptyGrid(rows, cols));
    };

    const cloneTileForMutation = (tile: Tile): Tile => ({
        ...tile,
        connections: { ...tile.connections },
        state: { ...tile.state }
    });

    const placeComponent = (row: number, col: number, component: Component | null) => {
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));

        // Check if trying to place the same component
        if (newGrid[row][col].component?.id === component?.id) {
            return false;
        }

        disconnectTileHelper(row, col, newGrid, gridSize);
        newGrid[row][col].component = component;
        newGrid[row][col].state = { vacuum: VACUUM_STATES.AIR, control: getDefaultControlState(component) };
        setGrid(newGrid);
        return true;
    };

    const toggleConnection = (startRow: number, startCol: number, endRow: number, endCol: number) => {
        const newGrid = connectTilesHelper(startRow, startCol, endRow, endCol, grid);
        if (newGrid) {
            setGrid(newGrid);
            return true;
        }
        return false;
    };

    const updateTileState = (row: number, col: number, updates: Partial<Tile['state']>) => {
        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        newGrid[row][col].state = { ...newGrid[row][col].state, ...updates };
        setGrid(newGrid);
    };

    const addColumnLeft = () => {
        const newGrid = grid.map(row => [createEmptyTile(), ...row]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    const addColumnRight = () => {
        const newGrid = grid.map(row => [...row, createEmptyTile()]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    const addRowTop = () => {
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        setGrid([newRow, ...grid]);
        setGridSize({ rows: gridSize.rows + 1, cols: gridSize.cols });
    };

    const addRowBottom = () => {
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        setGrid([...grid, newRow]);
        setGridSize({ rows: gridSize.rows + 1, cols: gridSize.cols });
    };

    const removeColumnLeft = () => {
        if (gridSize.cols <= 1) return false;

        const newGrid = grid.map((rowTiles) => {
            const clonedRow = rowTiles.map(cloneTileForMutation);
            if (clonedRow.length > 1) {
                clonedRow[1].connections.LEFT = false;
            }
            return clonedRow.slice(1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
        return true;
    };

    const removeColumnRight = () => {
        if (gridSize.cols <= 1) return false;

        const newGrid = grid.map((rowTiles) => {
            const clonedRow = rowTiles.map(cloneTileForMutation);
            const lastCol = clonedRow.length - 1;
            if (lastCol > 0) {
                clonedRow[lastCol - 1].connections.RIGHT = false;
            }
            return clonedRow.slice(0, -1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
        return true;
    };

    const removeRowTop = () => {
        if (gridSize.rows <= 1) return false;

        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        if (newGrid.length > 1) {
            newGrid[1].forEach(tile => {
                tile.connections.UP = false;
            });
        }

        setGrid(newGrid.slice(1));
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
        return true;
    };

    const removeRowBottom = () => {
        if (gridSize.rows <= 1) return false;

        const newGrid = grid.map(rowTiles => rowTiles.map(cloneTileForMutation));
        const lastRow = newGrid.length - 1;
        if (lastRow > 0) {
            newGrid[lastRow - 1].forEach(tile => {
                tile.connections.DOWN = false;
            });
        }

        setGrid(newGrid.slice(0, -1));
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
        return true;
    };

    const toggleControl = (row: number, col: number): boolean => {
        const tile = grid[row][col];
        if (!tile.component) return false;

        const componentId = tile.component.id;

        // Handle pumps
        if (['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(componentId)) {
            if (tile.state.control === 'off') {
                // Activating pump
                const result = activatePump(grid, row, col);
                setGrid(result.updatedGrid);
                return true;
            } else {
                // Deactivating pump
                const result = deactivatePump(grid, row, col);
                setGrid(result.updatedGrid);
                return true;
            }
        }

        // Handle venting valve
        if (componentId === 'venting-valve') {
            if (tile.state.control === 'closed') {
                // Opening venting valve
                const result = openVentingValve(grid, row, col);
                setGrid(result.updatedGrid);
                return true;
            } else {
                // Closing venting valve
                const result = closeVentingValve(grid, row, col);
                setGrid(result.updatedGrid);
                return true;
            }
        }

        // Handle regular valves (no simulation, just toggle)
        if (componentId === 'valve') {
            updateTileState(row, col, {
                control: tile.state.control === 'open' ? 'closed' : 'open'
            });
            return true;
        }

        return false;
    };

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
        toggleControl
    };
};