import { useState } from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';
import SaveAsDialog from './SaveAsDialog';
import OpenFileDialog from './OpenFileDialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';

interface TileConnections {
    UP: boolean;
    DOWN: boolean;
    LEFT: boolean;
    RIGHT: boolean;
}

interface Component {
    id: string;
    name: string;
    color: string;
    icon: string;
    minConnections: number;
    maxConnections: number;
    activeElement: boolean;
}

interface ComponentState {
    vacuum: 'vacuum' | 'air';
    control: 'on' | 'off' | 'open' | 'closed';
}

interface Tile {
    component: Component | null;
    connections: TileConnections;
    state: ComponentState;
}

const TileGridCanvas = () => {
    const [gridSize, setGridSize] = useState({ rows: 8, cols: 8 });
    const [showNewFileDialog, setShowNewFileDialog] = useState(false)
    const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
    const [grid, setGrid] = useState<Tile[][]>(
        Array(8).fill(null).map(() => Array(8).fill(null).map(() => ({
            component: null,
            connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
            state: { vacuum: 'air', control: 'closed' }  // Add this line
        })))
    );
    const [currentFileName, setCurrentFileName] = useState<string>('');
    const [currentFilePath, setCurrentFilePath] = useState<string>('');
    const [dragStart, setDragStart] = useState<{row: number, col: number} | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [showSaveAsDialog, setShowSaveAsDialog] = useState(false);
    const [showOpenFileDialog, setShowOpenFileDialog] = useState(false);
    const [selectedTile, setSelectedTile] = useState<{ row: number; col: number } | null>(null);


    // 1. Define your fixed constraints
    const canvasWidth = 800;
    const canvasHeight = 800;
    const internalPadding = 20; // The padding inside the gray box (px)

// 2. Calculate available space after padding and grid gaps
// Total Gap Space = (number of gaps) * gapSize.
// Since gap depends on tileSize, we'll use a fixed estimate or a ratio.
    const estimatedGap = 4;
    const availableW = canvasWidth - (internalPadding * 2) - (gridSize.cols * estimatedGap);
    const availableH = canvasHeight - (internalPadding * 2) - (gridSize.rows * estimatedGap);

// 3. Determine the perfect Tile Size to fit the 800px box exactly
    const tileWidth = Math.floor(availableW / gridSize.cols);
    const tileHeight = Math.floor(availableH / gridSize.rows);
    const tileSize = Math.max(20, Math.min(tileWidth, tileHeight)); // Minimum 20px for usability

// 4. Recalculate dynamic visuals based on the new constrained tileSize
    const strokeColor = '#1a1a1a'; // Change this one value to update everything
    const strokeWidth = Math.max(1, Math.floor(tileSize * 0.05));

    const tileGap = Math.max(2, Math.floor(tileSize * 0.08));
    const pipeWidth = Math.max(8, Math.floor(tileSize * 0.25));
    const pipeDepth = strokeWidth + (tileGap / 2) + 2;

    // Define available components
    const components: Component[] = [
        { id: 'pipe', name: 'Pipe', color: 'bg-slate-400', icon: '', minConnections: 2, maxConnections: 4, activeElement: false },
        { id: 'chamber', name: 'Chamber', color: 'bg-indigo-500', icon: '', minConnections: 1, maxConnections: 4, activeElement: false },
        { id: 'gauge', name: 'Gauge', color: 'bg-amber-400', icon: '', minConnections: 1, maxConnections: 1, activeElement: false },
        { id: 'hv-pump', name: 'H.V. Pump', color: 'bg-cyan-600', icon: '', minConnections: 2, maxConnections: 2, activeElement: true },
        { id: 'pumping-stand', name: 'Pumping stand', color: 'bg-emerald-600', icon: '', minConnections: 1, maxConnections: 1, activeElement: true },
        { id: 'fore-vacuum', name: 'Fore vacuum pump', color: 'bg-blue-700', icon: '', minConnections: 1, maxConnections: 1, activeElement: true },
        { id: 'valve', name: 'Valve', color: 'bg-rose-500', icon: '', minConnections: 2, maxConnections: 2, activeElement: true },
        { id: 'venting-valve', name: 'Venting valve', color: 'bg-orange-500', icon: '', minConnections: 1, maxConnections: 1, activeElement: true },
    ];

    const disconnectTile = (row: number, col: number, newGrid: Tile[][]) => {
        if (row > 0) {
            newGrid[row - 1][col].connections.DOWN = false;
            newGrid[row][col].connections.UP = false;
        }
        if (row < gridSize.rows - 1) {
            newGrid[row + 1][col].connections.UP = false;
            newGrid[row][col].connections.DOWN = false;
        }
        if (col > 0) {
            newGrid[row][col - 1].connections.RIGHT = false;
            newGrid[row][col].connections.LEFT = false;
        }
        if (col < gridSize.cols - 1) {
            newGrid[row][col + 1].connections.LEFT = false;
            newGrid[row][col].connections.RIGHT = false;
        }
    };

    const connectTiles = (startRow: number, startCol: number, endRow: number, endCol: number) => {
        const rowDiff = Math.abs(startRow - endRow);
        const colDiff = Math.abs(startCol - endCol);

        if ((rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1)) {
            const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}})));

            if (!newGrid[startRow][startCol].component || !newGrid[endRow][endCol].component) {
                setDragStart(null);
                setIsDragging(false);
                return;
            }

            if (startRow < endRow) {
                const currentState = newGrid[startRow][startCol].connections.DOWN;
                newGrid[startRow][startCol].connections.DOWN = !currentState;
                newGrid[endRow][endCol].connections.UP = !currentState;
            } else if (startRow > endRow) {
                const currentState = newGrid[startRow][startCol].connections.UP;
                newGrid[startRow][startCol].connections.UP = !currentState;
                newGrid[endRow][endCol].connections.DOWN = !currentState;
            } else if (startCol < endCol) {
                const currentState = newGrid[startRow][startCol].connections.RIGHT;
                newGrid[startRow][startCol].connections.RIGHT = !currentState;
                newGrid[endRow][endCol].connections.LEFT = !currentState;
            } else if (startCol > endCol) {
                const currentState = newGrid[startRow][startCol].connections.LEFT;
                newGrid[startRow][startCol].connections.LEFT = !currentState;
                newGrid[endRow][endCol].connections.RIGHT = !currentState;
            }

            setGrid(newGrid);
        }
    };
    const createEmptyTile = (): Tile => ({
        component: null,
        connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
        state: { vacuum: 'air', control: 'closed' }
    });

    const handleMouseDown = (row: number, col: number) => {
        setDragStart({ row, col });
        setIsDragging(false);
    };

    const handleMouseMove = (row: number, col: number) => {
        if (dragStart && (dragStart.row !== row || dragStart.col !== col)) {
            setIsDragging(true);
        }
    };
    const handleControlClick = (row: number, col: number, e: React.MouseEvent) => {
        e.stopPropagation(); // Prevent tile click

        const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}, state: {...t.state}})));
        const tile = newGrid[row][col];

        if (!tile.component) return;

        const componentId = tile.component.id;

        // Toggle control based on component type
        if (['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(componentId)) {
            tile.state.control = tile.state.control === 'on' ? 'off' : 'on';
        } else if (['valve', 'venting-valve'].includes(componentId)) {
            tile.state.control = tile.state.control === 'open' ? 'closed' : 'open';
        }

        setGrid(newGrid);
    };

    const handleVacuumClick = (row: number, col: number, e: React.MouseEvent) => {
        e.stopPropagation(); // Prevent tile click

        const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}, state: {...t.state}})));
        const tile = newGrid[row][col];

        if (!tile.component) return;

        tile.state.vacuum = tile.state.vacuum === 'air' ? 'vacuum' : 'air';

        setGrid(newGrid);
    };

    const handleMouseUp = (row: number, col: number) => {
        if (!dragStart) return;

        // If we dragged to a different tile, try to connect
        if (isDragging && (dragStart.row !== row || dragStart.col !== col)) {
            connectTiles(dragStart.row, dragStart.col, row, col);
        }
        // Otherwise, it's a simple click - place component (only if something is selected)
        else if (!isDragging && selectedComponent !== undefined) {
            const newGrid = grid.map(r => r.map(t => ({...t, connections: {...t.connections}})));

            const currentTile = newGrid[row][col];
            if (currentTile.component?.id === selectedComponent?.id) {
                setDragStart(null);
                setIsDragging(false);
                return;
            }

            disconnectTile(row, col, newGrid);
            newGrid[row][col].component = selectedComponent;
            // Reset state when placing new component
            newGrid[row][col].state = { vacuum: 'air', control: selectedComponent ? 'off' : 'closed' };
            setGrid(newGrid);
        }

        setDragStart(null);
        setIsDragging(false);
    };

    const handleClearGrid = () => {
        setGrid(Array(gridSize.rows).fill(null).map(() =>
            Array(gridSize.cols).fill(null).map(() => ({
                component: null,
                connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
                state: { vacuum: 'air', control: 'closed' }
            }))
        ));
    };
    // Add column to the left
    const handleAddColumnLeft = () => {
        const newGrid = grid.map(row => [
            createEmptyTile(),
            ...row
        ]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    // Add column to the right
    const handleAddColumnRight = () => {
        const newGrid = grid.map(row => [
            ...row,
            createEmptyTile()
        ]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    // Add row to the top
    const handleAddRowTop = () => {
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        const newGrid = [newRow, ...grid];
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows + 1, cols: gridSize.cols });
    };

    // Add row to the bottom
    const handleAddRowBottom = () => {
        const newRow = Array(gridSize.cols).fill(null).map(createEmptyTile);
        const newGrid = [...grid, newRow];
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows + 1, cols: gridSize.cols });
    };

    // Remove column from the left
    const handleRemoveColumnLeft = () => {
        if (gridSize.cols <= 1) {
            alert('Cannot remove: Grid must have at least 1 column');
            return;
        }

        // Disconnect all tiles in the leftmost column
        const newGrid = grid.map((row) => {
            // Disconnect the first tile from its right neighbor
            if (row.length > 1 && row[1]) {
                row[1].connections.LEFT = false;
            }
            // Remove the first column
            return row.slice(1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
    };

    // Remove column from the right
    const handleRemoveColumnRight = () => {
        if (gridSize.cols <= 1) {
            alert('Cannot remove: Grid must have at least 1 column');
            return;
        }

        // Disconnect all tiles in the rightmost column
        const newGrid = grid.map((row) => {
            const lastCol = row.length - 1;
            // Disconnect the last tile from its left neighbor
            if (lastCol > 0 && row[lastCol - 1]) {
                row[lastCol - 1].connections.RIGHT = false;
            }
            // Remove the last column
            return row.slice(0, -1);
        });

        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols - 1 });
    };

    // Remove row from the top
    const handleRemoveRowTop = () => {
        if (gridSize.rows <= 1) {
            alert('Cannot remove: Grid must have at least 1 row');
            return;
        }

        // Disconnect all tiles in the top row from their bottom neighbors
        if (grid.length > 1) {
            grid[1].forEach(tile => {
                tile.connections.UP = false;
            });
        }

        const newGrid = grid.slice(1);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
    };

    // Remove row from the bottom
    const handleRemoveRowBottom = () => {
        if (gridSize.rows <= 1) {
            alert('Cannot remove: Grid must have at least 1 row');
            return;
        }

        // Disconnect all tiles in the bottom row from their top neighbors
        const lastRow = grid.length - 1;
        if (lastRow > 0) {
            grid[lastRow - 1].forEach(tile => {
                tile.connections.DOWN = false;
            });
        }

        const newGrid = grid.slice(0, -1);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows - 1, cols: gridSize.cols });
    };

    const renderConnection = (tile: Tile, rowIndex: number, colIndex: number) => {
        const wallThickness = strokeWidth;
        const waterWidth = pipeWidth - (wallThickness * 2);

        // Add 1px to the depth so the two halves overlap in the middle
        const overlapDepth = pipeDepth + 1;

        return (
            <>
                {/* UP Connection */}
                {tile.connections.UP && rowIndex > 0 && (
                    <div
                        className="absolute top-0 left-1/2 -translate-x-1/2 z-10"
                        style={{
                            width: `${pipeWidth}px`,
                            height: `${overlapDepth}px`, // Using overlapDepth
                            transform: `translate(-50%, -${pipeDepth}px)`,
                        }}
                    >
                        <div className="absolute left-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute right-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute bottom-0 left-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>

                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${wallThickness - 1}px`,
                                bottom: `${wallThickness - 1}px`,
                                width: `${waterWidth + 2}px`,
                                height: `calc(100% - ${wallThickness - 1}px)`
                            }}
                        ></div>
                    </div>
                )}

                {/* DOWN Connection */}
                {tile.connections.DOWN && rowIndex < gridSize.rows - 1 && (
                    <div
                        className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10"
                        style={{
                            width: `${pipeWidth}px`,
                            height: `${overlapDepth}px`, // Using overlapDepth
                            transform: `translate(-50%, ${pipeDepth}px)`,
                        }}
                    >
                        <div className="absolute left-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute right-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute top-0 left-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>

                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${wallThickness - 1}px`,
                                top: `${wallThickness - 1}px`,
                                width: `${waterWidth + 2}px`,
                                height: `calc(100% - ${wallThickness - 1}px)`
                            }}
                        ></div>
                    </div>
                )}

                {/* LEFT Connection */}
                {tile.connections.LEFT && colIndex > 0 && (
                    <div
                        className="absolute left-0 top-1/2 -translate-y-1/2 z-10"
                        style={{
                            width: `${overlapDepth}px`, // Using overlapDepth
                            height: `${pipeWidth}px`,
                            transform: `translate(-${pipeDepth}px, -50%)`,
                        }}
                    >
                        <div className="absolute left-0 top-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute left-0 bottom-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute right-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>

                        <div
                            className="absolute bg-blue-400"
                            style={{
                                right: `${wallThickness - 1}px`,
                                top: `${wallThickness - 1}px`,
                                width: `calc(100% - ${wallThickness - 1}px)`,
                                height: `${waterWidth + 2}px`
                            }}
                        ></div>
                    </div>
                )}

                {/* RIGHT Connection */}
                {tile.connections.RIGHT && colIndex < gridSize.cols - 1 && (
                    <div
                        className="absolute right-0 top-1/2 -translate-y-1/2 z-10"
                        style={{
                            width: `${overlapDepth}px`, // Using overlapDepth
                            height: `${pipeWidth}px`,
                            transform: `translate(${pipeDepth}px, -50%)`,
                        }}
                    >
                        <div className="absolute left-0 top-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute left-0 bottom-0 w-full" style={{ height: `${wallThickness}px`, backgroundColor: strokeColor }}></div>
                        <div className="absolute left-0 top-0 h-full" style={{ width: `${wallThickness}px`, backgroundColor: strokeColor }}></div>

                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${wallThickness - 1}px`,
                                top: `${wallThickness - 1}px`,
                                width: `calc(100% - ${wallThickness - 1}px)`,
                                height: `${waterWidth + 2}px`
                            }}
                        ></div>
                    </div>
                )}
            </>
        );
    };

    const handleCreateNewFile = (fileName: string, width: number, height: number, fullPath: string) => {
        console.log('Creating new file:', { fileName, width, height, path: fullPath });

        // Store file information
        setCurrentFileName(fileName);
        setCurrentFilePath(fullPath);

        // Update grid size
        setGridSize({ rows: height, cols: width });

        // Reset grid with new dimensions
        setGrid(Array(height).fill(null).map(() =>
            Array(width).fill(null).map(() => ({
                component: null,
                connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
                state: { vacuum: 'air', control: 'closed' }
            }))
        ));

        // Reset selection
        setSelectedComponent(undefined as any);
    };

    const handleSave = async () => {
        if (!currentFilePath) {
            alert('No file path set. Please create a new file first (File → New).');
            return;
        }

        try {
            const boardData = {
                Board: grid.map(row =>
                    row.map(tile => ({
                        State: tile.component ? tile.component.id : null,
                        connections: {
                            UP: tile.connections.UP,
                            DOWN: tile.connections.DOWN,
                            LEFT: tile.connections.LEFT,
                            RIGHT: tile.connections.RIGHT
                        },
                        state: tile.state
                    }))
                )
            };

            await writeTextFile(currentFilePath, JSON.stringify(boardData, null, 2));
            console.log('Board saved successfully to:', currentFilePath);
            alert('Board saved successfully!');
        } catch (error) {
            console.error('Failed to save board:', error);
            alert('Failed to save board: ' + error);
        }
    };
    const handleSaveAs = async (fileName: string, fullPath: string) => {
        setCurrentFileName(fileName);
        setCurrentFilePath(fullPath);

        await handleSave();
    };
    const handleOpen = (fileName: string, width: number, height: number, filePath: string, boardData: any) => {
        console.log('Opening file:', { fileName, width, height, filePath });

        setCurrentFileName(fileName);
        setCurrentFilePath(filePath);
        setGridSize({ rows: height, cols: width });

        const loadedGrid: Tile[][] = boardData.Board.map((row: any[]) =>
            row.map((tileData: any) => ({
                component: tileData.State ? components.find(c => c.id === tileData.State) || null : null,
                connections: {
                    UP: tileData.connections.UP || false,
                    DOWN: tileData.connections.DOWN || false,
                    LEFT: tileData.connections.LEFT || false,
                    RIGHT: tileData.connections.RIGHT || false
                },
                state: tileData.state || { vacuum: 'air', control: 'closed' }
            }))
        );

        setGrid(loadedGrid);
        setSelectedComponent(undefined as any);
    };
    const handleRightClick = (row: number, col: number, e: React.MouseEvent) => {
        e.preventDefault(); // Prevent context menu
        setSelectedTile({ row, col });
    };
    const getConnectionCount = (tile: Tile): number => {
        let count = 0;
        if (tile.connections.UP) count++;
        if (tile.connections.DOWN) count++;
        if (tile.connections.LEFT) count++;
        if (tile.connections.RIGHT) count++;
        return count;
    };

    return (
        <div className="h-screen flex flex-col">
            <Header
                onNew={() => setShowNewFileDialog(true)}
                onOpen={() => setShowOpenFileDialog(true)}
                onSave={handleSave}
                onSaveAs={() => setShowSaveAsDialog(true)}
                onAddColumnLeft={handleAddColumnLeft}
                onAddColumnRight={handleAddColumnRight}
                onAddRowTop={handleAddRowTop}
                onAddRowBottom={handleAddRowBottom}
                onRemoveColumnLeft={handleRemoveColumnLeft}
                onRemoveColumnRight={handleRemoveColumnRight}
                onRemoveRowTop={handleRemoveRowTop}
                onRemoveRowBottom={handleRemoveRowBottom}
            />

            <div className="flex-1 bg-gray-100 p-8 overflow-auto">
                <div className="max-w-6xl mx-auto">
                    <div className="flex items-center justify-between mb-6">
                        <h1 className="text-3xl font-bold text-gray-800">Vacuum System Designer</h1>
                        {currentFileName && (
                            <div className="text-sm text-gray-600">
                                <span className="font-semibold">File:</span> {currentFileName}.json
                            </div>
                        )}
                    </div>

                    <div className="flex gap-8">
                        {/* Component Palette */}
                        <div className="bg-white rounded-lg shadow-lg p-6 w-64">
                            <h2 className="text-xl font-semibold mb-4 text-gray-700">Tools</h2>
                            <div className="space-y-2">
                                {/* Eraser/Remove is now on top */}
                                <button
                                    onClick={() => setSelectedComponent(null)}
                                    className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all mb-4 ${
                                        selectedComponent === null
                                            ? 'ring-4 ring-blue-500 scale-105 bg-white border-2 border-gray-300'
                                            : 'bg-gray-100 hover:bg-gray-200 border border-transparent'
                                    }`}
                                >
                                    <span className="text-2xl">🚫</span>
                                    <span className="font-medium text-gray-700">Remove (Eraser)</span>
                                </button>

                                <hr className="mb-4 border-gray-200" />

                                {components.map((component) => (
                                    <button
                                        key={component.id}
                                        onClick={() => {
                                            if (selectedComponent?.id === component.id) {
                                                setSelectedComponent(undefined as any);
                                            } else {
                                                setSelectedComponent(component);
                                            }
                                        }}
                                        className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all ${
                                            selectedComponent?.id === component.id
                                                ? 'ring-4 ring-blue-400 scale-105 shadow-md'
                                                : 'hover:brightness-110'
                                        } ${component.color}`}
                                    >
                                        <span className="text-xl text-white">{component.icon}</span>
                                        <span className="font-medium text-white text-sm">{component.name}</span>
                                    </button>
                                ))}
                            </div>

                            <button
                                onClick={handleClearGrid}
                                className="w-full mt-6 p-3 bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-600 hover:text-white transition-all font-semibold"
                            >
                                Clear Grid
                            </button>
                        </div>

                        {/* Grid Canvas */}
                        <div className="flex-1">
                            <div className="bg-white rounded-lg shadow-lg p-6 flex flex-col items-center">
                                <h2 className="text-xl font-semibold mb-4 text-gray-700 self-start">System Diagram</h2>

                                <div
                                    className="bg-gray-200 rounded-lg flex items-center justify-center overflow-hidden border border-gray-300"
                                    style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
                                >
                                    <div
                                        className="bg-gray-400 relative shadow-xl"
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: `repeat(${gridSize.cols}, ${tileSize}px)`,
                                            gridTemplateRows: `repeat(${gridSize.rows}, ${tileSize}px)`,
                                            gap: `${tileGap}px`,
                                            padding: `${internalPadding}px`,
                                            width: 'fit-content',
                                            height: 'fit-content',
                                            overflow: 'visible',
                                            borderRadius: `${Math.max(12, tileSize * 0.2)}px`
                                        }}
                                    >
                                        {grid.map((row, rowIndex) => (
                                            row.map((tile, colIndex) => (
                                                <div key={`${rowIndex}-${colIndex}`} className="relative" style={{ width: `${tileSize}px`, height: `${tileSize}px` }}>
                                                    <div
                                                        onMouseDown={() => handleMouseDown(rowIndex, colIndex)}
                                                        onMouseMove={() => handleMouseMove(rowIndex, colIndex)}
                                                        onMouseUp={() => handleMouseUp(rowIndex, colIndex)}
                                                        onContextMenu={(e) => handleRightClick(rowIndex, colIndex, e)}  // Add this line
                                                        className={`cursor-pointer transition-all hover:brightness-95 flex flex-col items-center justify-between select-none relative z-20 ${
                                                            tile.component ? tile.component.color : 'bg-white hover:bg-gray-50'
                                                        }`}
                                                        style={{
                                                            width: '100%',
                                                            height: '100%',
                                                            borderWidth: `${strokeWidth}px`,
                                                            borderStyle: 'solid',
                                                            borderColor: strokeColor,
                                                            borderRadius: `${tileSize * 0.15}px`,
                                                            boxShadow: tile.component ? 'inset 0 2px 4px rgba(0,0,0,0.1)' : 'none',
                                                            padding: `${Math.max(2, tileSize * 0.05)}px`
                                                        }}
                                                    >
                                                        {/* Component Label Badge */}
                                                        {tile.component && (
                                                            <div
                                                                className="absolute top-1 left-1 bg-white border border-black px-1.5 py-0.5 rounded-full z-30 pointer-events-none shadow-sm"
                                                                style={{
                                                                    fontSize: `${Math.max(8, Math.floor(tileSize * 0.18))}px`,
                                                                    maxWidth: '90%',
                                                                    overflow: 'hidden',
                                                                    textOverflow: 'ellipsis',
                                                                    whiteSpace: 'nowrap',
                                                                    fontWeight: '700',
                                                                    color: 'black',
                                                                    lineHeight: '1'
                                                                }}
                                                            >
                                                                {tile.component.name}
                                                            </div>
                                                        )}

                                                        {/* Status and Control Section at Bottom */}
                                                        {tile.component && (
                                                            <div
                                                                className="w-full flex items-center justify-center gap-1 z-30"
                                                                style={{
                                                                    fontSize: `${Math.max(6, Math.floor(tileSize * 0.12))}px`,
                                                                    marginTop: 'auto'
                                                                }}
                                                            >
                                                                {/* Vacuum Status Button */}
                                                                <button
                                                                    onClick={(e) => handleVacuumClick(rowIndex, colIndex, e)}
                                                                    className="px-1 py-0.5 rounded font-bold border border-black transition-colors"
                                                                    style={{
                                                                        fontSize: `${Math.max(6, Math.floor(tileSize * 0.1))}px`,
                                                                        backgroundColor: tile.state.vacuum === 'vacuum' ? '#a78bfa' : '#e0e7ff',
                                                                        color: 'black'
                                                                    }}
                                                                >
                                                                    {tile.state.vacuum === 'vacuum' ? 'VAC' : 'AIR'}
                                                                </button>

                                                                {/* Control Button (for pumps and valves) */}
                                                                {(['pumping-stand', 'hv-pump', 'fore-vacuum', 'valve', 'venting-valve'].includes(tile.component.id)) && (
                                                                    <button
                                                                        onClick={(e) => handleControlClick(rowIndex, colIndex, e)}
                                                                        className="px-1 py-0.5 rounded font-bold border border-black transition-colors"
                                                                        style={{
                                                                            fontSize: `${Math.max(6, Math.floor(tileSize * 0.1))}px`,
                                                                            backgroundColor:
                                                                                (tile.state.control === 'on' || tile.state.control === 'open')
                                                                                    ? '#22c55e'
                                                                                    : '#ef4444',
                                                                            color: 'white'
                                                                        }}
                                                                    >
                                                                        {tile.state.control === 'on' ? 'ON' :
                                                                            tile.state.control === 'off' ? 'OFF' :
                                                                                tile.state.control === 'open' ? 'OPEN' : 'CLOSED'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )}

                                                        {renderConnection(tile, rowIndex, colIndex)}
                                                    </div>
                                                </div>
                                            ))
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                        {/* Info Panel */}
                        <div className="bg-white rounded-lg shadow-lg p-6 w-80">
                            <h2 className="text-xl font-semibold mb-4 text-gray-700">Info Panel</h2>

                            {selectedTile && grid[selectedTile.row]?.[selectedTile.col]?.component ? (
                                (() => {
                                    const tile = grid[selectedTile.row][selectedTile.col];
                                    const connectionCount = getConnectionCount(tile);
                                    const component = tile.component!;

                                    return (
                                        <div className="space-y-4">
                                            {/* Component Preview */}
                                            <div className="flex flex-col items-center">
                                                <div
                                                    className={`w-32 h-32 rounded-lg flex flex-col items-center justify-between border-4 border-black shadow-md ${component.color}`}
                                                    style={{ padding: '8px' }}
                                                >
                                                    <div className="bg-white border border-black px-2 py-1 rounded-full text-xs font-bold">
                                                        {component.name}
                                                    </div>

                                                    <div className="flex gap-2 mt-auto">
                                                        <div className="px-2 py-1 bg-white border border-black rounded text-xs font-bold">
                                                            {tile.state.vacuum === 'vacuum' ? 'VAC' : 'AIR'}
                                                        </div>
                                                        {component.activeElement && (
                                                            <div
                                                                className="px-2 py-1 border border-black rounded text-xs font-bold text-white"
                                                                style={{
                                                                    backgroundColor:
                                                                        (tile.state.control === 'on' || tile.state.control === 'open')
                                                                            ? '#22c55e'
                                                                            : '#ef4444'
                                                                }}
                                                            >
                                                                {tile.state.control === 'on' ? 'ON' :
                                                                    tile.state.control === 'off' ? 'OFF' :
                                                                        tile.state.control === 'open' ? 'OPEN' : 'CLOSED'}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <p className="mt-2 text-sm font-semibold text-gray-700">{component.name}</p>
                                            </div>

                                            {/* Action Controls */}
                                            <div className="border-t pt-4">
                                                <h3 className="font-semibold text-sm mb-2">Actions</h3>
                                                <div className="space-y-2">
                                                    <button
                                                        onClick={(e) => {
                                                            handleVacuumClick(selectedTile.row, selectedTile.col, e);
                                                        }}
                                                        className="w-full px-3 py-2 rounded-lg border-2 border-gray-300 hover:border-blue-400 transition-colors flex justify-between items-center"
                                                    >
                                                        <span className="text-sm font-medium">Vacuum State:</span>
                                                        <span className="text-sm font-bold px-2 py-1 rounded bg-gray-100">
                                        {tile.state.vacuum === 'vacuum' ? 'VACUUM' : 'AIR'}
                                    </span>
                                                    </button>

                                                    {component.activeElement && (
                                                        <button
                                                            onClick={(e) => {
                                                                handleControlClick(selectedTile.row, selectedTile.col, e);
                                                            }}
                                                            className="w-full px-3 py-2 rounded-lg border-2 border-gray-300 hover:border-blue-400 transition-colors flex justify-between items-center"
                                                        >
                                        <span className="text-sm font-medium">
                                            {['valve', 'venting-valve'].includes(component.id) ? 'Valve:' : 'Power:'}
                                        </span>
                                                            <span
                                                                className="text-sm font-bold px-2 py-1 rounded text-white"
                                                                style={{
                                                                    backgroundColor:
                                                                        (tile.state.control === 'on' || tile.state.control === 'open')
                                                                            ? '#22c55e'
                                                                            : '#ef4444'
                                                                }}
                                                            >
                                            {tile.state.control.toUpperCase()}
                                        </span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Basic Information */}
                                            <div className="border-t pt-4">
                                                <h3 className="font-semibold text-sm mb-2">Basic Information</h3>
                                                <div className="space-y-1 text-sm">
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-600">Current Connections:</span>
                                                        <span className="font-semibold">{connectionCount}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-600">Min Connections:</span>
                                                        <span className="font-semibold">{component.minConnections}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-600">Max Connections:</span>
                                                        <span className="font-semibold">{component.maxConnections}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-600">Active Element:</span>
                                                        <span className="font-semibold">{component.activeElement ? 'Yes' : 'No'}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Warnings */}
                                            <div className="border-t pt-4">
                                                <h3 className="font-semibold text-sm mb-2 text-yellow-700">⚠️ Warnings</h3>
                                                <div className="space-y-1">
                                                    {connectionCount < component.minConnections && (
                                                        <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-xs text-yellow-800">
                                                            Insufficient connections: {connectionCount}/{component.minConnections} minimum
                                                        </div>
                                                    )}
                                                    {connectionCount > component.maxConnections && (
                                                        <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-xs text-yellow-800">
                                                            Too many connections: {connectionCount}/{component.maxConnections} maximum
                                                        </div>
                                                    )}
                                                    {connectionCount >= component.minConnections && connectionCount <= component.maxConnections && (
                                                        <div className="text-xs text-gray-500 italic">No warnings</div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Errors */}
                                            <div className="border-t pt-4">
                                                <h3 className="font-semibold text-sm mb-2 text-red-700">❌ Errors</h3>
                                                <div className="text-xs text-gray-500 italic">
                                                    No errors detected
                                                </div>
                                                <div className="text-xs text-gray-400 mt-2">
                                                    (Error detection will be expanded)
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })()
                            ) : (
                                <div className="text-center text-gray-500 py-8">
                                    <p className="text-sm">Right-click on a component tile to view details</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {showNewFileDialog && (
                <NewFileDialog
                    onClose={() => setShowNewFileDialog(false)}
                    onCreate={handleCreateNewFile}
                />
            )}

            {showSaveAsDialog && (
                <SaveAsDialog
                    initialFileName={currentFileName || 'untitled'}
                    onClose={() => setShowSaveAsDialog(false)}
                    onSaveAs={handleSaveAs}
                />
            )}
            {showOpenFileDialog && (
                <OpenFileDialog
                    onClose={() => setShowOpenFileDialog(false)}
                    onOpen={handleOpen}
                />
            )}
        </div>
    );
};

export default TileGridCanvas;