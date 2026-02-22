import { useState } from 'react';
import { Grid, GridSize, Tile, Component, TilePosition } from '../types';
import { createEmptyGrid, createEmptyTile } from '../utils/gridHelpers';
import { disconnectTile as disconnectTileHelper, connectTiles as connectTilesHelper } from '../utils/connectionHelpers';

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

    const placeComponent = (row: number, col: number, component: Component | null) => {
        const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}})));

        // Check if trying to place the same component
        if (newGrid[row][col].component?.id === component?.id) {
            return false;
        }

        disconnectTileHelper(row, col, newGrid, gridSize);
        newGrid[row][col].component = component;
        newGrid[row][col].state = { vacuum: 'air', control: component ? 'off' : 'closed' };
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
        const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}, state: {...t.state}})));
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

        const newGrid = grid.map((row) => {
            if (row.length > 1 && row[1]) {
                row[1].connections.LEFT = false;
            }
            return row.slice(1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
        return true;
    };

    const removeColumnRight = () => {
        if (gridSize.cols <= 1) return false;

        const newGrid = grid.map((row) => {
            const lastCol = row.length - 1;
            if (lastCol > 0 && row[lastCol - 1]) {
                row[lastCol - 1].connections.RIGHT = false;
            }
            return row.slice(0, -1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
        return true;
    };

    const removeRowTop = () => {
        if (gridSize.rows <= 1) return false;

        if (grid.length > 1) {
            grid[1].forEach(tile => {
                tile.connections.UP = false;
            });
        }

        setGrid(grid.slice(1));
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
        return true;
    };

    const removeRowBottom = () => {
        if (gridSize.rows <= 1) return false;

        const lastRow = grid.length - 1;
        if (lastRow > 0) {
            grid[lastRow - 1].forEach(tile => {
                tile.connections.DOWN = false;
            });
        }

        setGrid(grid.slice(0, -1));
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
        return true;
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
        setIsDragging
    };
};