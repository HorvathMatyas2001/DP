import { useState } from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';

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
}

interface Tile {
    component: Component | null;
    connections: TileConnections;
}

const TileGridCanvas = () => {
    const [gridSize, setGridSize] = useState({ rows: 8, cols: 8 });
    const [showNewFileDialog, setShowNewFileDialog] = useState(false)
    const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
    const [grid, setGrid] = useState<Tile[][]>(
        Array(8).fill(null).map(() => Array(8).fill(null).map(() => ({
            component: null,
            connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false }
        })))
    );
    const [dragStart, setDragStart] = useState<{row: number, col: number} | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    // Dynamic variables
    const tileBorderWidth = 4; // 4px border
    const tileGap = 4; // 4px gap between tiles (from grid gap-1)
    const pipeWidth = 16; // Width of the pipe opening
    const pipeDepth = tileBorderWidth + (tileGap / 2); // How far the pipe extends

    // Define available components
    const components: Component[] = [
        { id: 'wall', name: 'Wall', color: 'bg-gray-700', icon: '🧱' },
        { id: 'water', name: 'Water', color: 'bg-blue-400', icon: '💧' },
        { id: 'grass', name: 'Grass', color: 'bg-green-500', icon: '🌱' },
        { id: 'fire', name: 'Fire', color: 'bg-red-500', icon: '🔥' },
        { id: 'tree', name: 'Tree', color: 'bg-green-700', icon: '🌲' },
        { id: 'rock', name: 'Rock', color: 'bg-gray-500', icon: '🪨' },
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

    const handleMouseDown = (row: number, col: number) => {
        setDragStart({ row, col });
        setIsDragging(false);
    };

    const handleMouseMove = (row: number, col: number) => {
        if (dragStart && (dragStart.row !== row || dragStart.col !== col)) {
            setIsDragging(true);
        }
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
            disconnectTile(row, col, newGrid);
            newGrid[row][col].component = selectedComponent;
            setGrid(newGrid);
        }

        setDragStart(null);
        setIsDragging(false);
    };

    const handleClearGrid = () => {
        setGrid(Array(gridSize.rows).fill(null).map(() =>
            Array(gridSize.cols).fill(null).map(() => ({
                component: null,
                connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false }
            }))
        ));
    };
    // Add column to the left
    const handleAddColumnLeft = () => {
        const newGrid = grid.map(row => [
            { component: null, connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false } },
            ...row
        ]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    // Add column to the right
    const handleAddColumnRight = () => {
        const newGrid = grid.map(row => [
            ...row,
            { component: null, connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false } }
        ]);
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows, cols: gridSize.cols + 1 });
    };

    // Add row to the top
    const handleAddRowTop = () => {
        const newRow = Array(gridSize.cols).fill(null).map(() => ({
            component: null,
            connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false }
        }));
        const newGrid = [newRow, ...grid];
        setGrid(newGrid);
        setGridSize({ rows: gridSize.rows + 1, cols: gridSize.cols });
    };

    // Add row to the bottom
    const handleAddRowBottom = () => {
        const newRow = Array(gridSize.cols).fill(null).map(() => ({
            component: null,
            connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false }
        }));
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
        const borderThickness = 2; // Thickness of the pipe border
        const waterWidth = pipeWidth - (borderThickness * 2); // Inner water width

        return (
            <>
                {/* UP Connection - U-shape with opening at TOP (towards the tile above) */}
                {tile.connections.UP && rowIndex > 0 && (
                    <div
                        className="absolute top-0 left-1/2 -translate-x-1/2 bg-black z-10"
                        style={{
                            width: `${pipeWidth}px`,
                            height: `${pipeDepth}px`,
                            transform: `translate(-50%, -${pipeDepth}px)`,
                        }}
                    >
                        {/* Left border */}
                        <div className="absolute left-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Right border */}
                        <div className="absolute right-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Bottom border */}
                        <div className="absolute bottom-0 left-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Water inside */}
                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${borderThickness}px`,
                                bottom: `${borderThickness}px`,
                                width: `${waterWidth}px`,
                                height: `calc(100% - ${borderThickness}px)`
                            }}
                        ></div>
                    </div>
                )}

                {/* DOWN Connection - U-shape with opening at BOTTOM (towards the tile below) */}
                {tile.connections.DOWN && rowIndex < gridSize.rows - 1 && (
                    <div
                        className="absolute bottom-0 left-1/2 -translate-x-1/2 bg-black z-10"
                        style={{
                            width: `${pipeWidth}px`,
                            height: `${pipeDepth}px`,
                            transform: `translate(-50%, ${pipeDepth}px)`,
                        }}
                    >
                        {/* Left border */}
                        <div className="absolute left-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Right border */}
                        <div className="absolute right-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Top border */}
                        <div className="absolute top-0 left-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Water inside */}
                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${borderThickness}px`,
                                top: `${borderThickness}px`,
                                width: `${waterWidth}px`,
                                height: `calc(100% - ${borderThickness}px)`
                            }}
                        ></div>
                    </div>
                )}

                {/* LEFT Connection - U-shape with opening at LEFT (towards the tile on the left) */}
                {tile.connections.LEFT && colIndex > 0 && (
                    <div
                        className="absolute left-0 top-1/2 -translate-y-1/2 bg-black z-10"
                        style={{
                            width: `${pipeDepth}px`,
                            height: `${pipeWidth}px`,
                            transform: `translate(-${pipeDepth}px, -50%)`,
                        }}
                    >
                        {/* Top border */}
                        <div className="absolute left-0 top-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Bottom border */}
                        <div className="absolute left-0 bottom-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Right border */}
                        <div className="absolute right-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Water inside */}
                        <div
                            className="absolute bg-blue-400"
                            style={{
                                right: `${borderThickness}px`,
                                top: `${borderThickness}px`,
                                width: `calc(100% - ${borderThickness}px)`,
                                height: `${waterWidth}px`
                            }}
                        ></div>
                    </div>
                )}

                {/* RIGHT Connection - U-shape with opening at RIGHT (towards the tile on the right) */}
                {tile.connections.RIGHT && colIndex < gridSize.cols - 1 && (
                    <div
                        className="absolute right-0 top-1/2 -translate-y-1/2 bg-black z-10"
                        style={{
                            width: `${pipeDepth}px`,
                            height: `${pipeWidth}px`,
                            transform: `translate(${pipeDepth}px, -50%)`,
                        }}
                    >
                        {/* Top border */}
                        <div className="absolute left-0 top-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Bottom border */}
                        <div className="absolute left-0 bottom-0 bg-black" style={{ width: '100%', height: `${borderThickness}px` }}></div>
                        {/* Left border */}
                        <div className="absolute left-0 top-0 bg-black" style={{ width: `${borderThickness}px`, height: '100%' }}></div>
                        {/* Water inside */}
                        <div
                            className="absolute bg-blue-400"
                            style={{
                                left: `${borderThickness}px`,
                                top: `${borderThickness}px`,
                                width: `calc(100% - ${borderThickness}px)`,
                                height: `${waterWidth}px`
                            }}
                        ></div>
                    </div>
                )}
            </>
        );
    };

    const handleCreateNewFile = (fileName: string, width: number, height: number, path: string) => {
        console.log('Creating new file:', { fileName, width, height, path });

        // Update grid size
        setGridSize({ rows: height, cols: width });

        // Reset grid with new dimensions
        setGrid(Array(height).fill(null).map(() =>
            Array(width).fill(null).map(() => ({
                component: null,
                connections: { UP: false, DOWN: false, LEFT: false, RIGHT: false }
            }))
        ));

        // Reset selection
        setSelectedComponent(undefined as any);
    };

    return (
        <div className="h-screen flex flex-col">
            <Header
                onNew={() => setShowNewFileDialog(true)}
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
                    <h1 className="text-3xl font-bold text-gray-800 mb-6">Tile Grid Canvas</h1>

                    <div className="flex gap-8">
                        {/* Component Palette */}
                        <div className="bg-white rounded-lg shadow-lg p-6 w-64">
                            <h2 className="text-xl font-semibold mb-4 text-gray-700">Component Palette</h2>
                            <div className="space-y-2">
                                {components.map((component) => (
                                    <button
                                        key={component.id}
                                        onClick={() => {
                                            // If already selected, deselect it (set to undefined)
                                            if (selectedComponent?.id === component.id) {
                                                setSelectedComponent(undefined as any);
                                            } else {
                                                setSelectedComponent(component);
                                            }
                                        }}
                                        className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all ${
                                            selectedComponent?.id === component.id
                                                ? 'ring-4 ring-blue-500 scale-105'
                                                : 'hover:bg-gray-100'
                                        } ${component.color}`}
                                    >
                                        <span className="text-2xl">{component.icon}</span>
                                        <span className="font-medium text-white">{component.name}</span>
                                    </button>
                                ))}
                                <button
                                    onClick={() => setSelectedComponent(null)}
                                    className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all ${
                                        selectedComponent === null
                                            ? 'ring-4 ring-blue-500 scale-105 bg-white'
                                            : 'bg-gray-200 hover:bg-gray-300'
                                    }`}
                                >
                                    <span className="text-2xl">🚫</span>
                                    <span className="font-medium text-gray-700">Eraser</span>
                                </button>
                            </div>

                            <button
                                onClick={handleClearGrid}
                                className="w-full mt-4 p-3 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors"
                            >
                                Clear Grid
                            </button>
                        </div>

                        {/* Grid Canvas */}
                        <div className="flex-1">
                            <div className="bg-white rounded-lg shadow-lg p-6">
                                <h2 className="text-xl font-semibold mb-4 text-gray-700">Canvas</h2>
                                <div className="inline-block bg-gray-400 p-1 rounded-lg">
                                    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${gridSize.cols}, 64px)` }}>
                                        {grid.map((row, rowIndex) => (
                                            row.map((tile, colIndex) => (
                                                <div
                                                    key={`${rowIndex}-${colIndex}`}
                                                    onMouseDown={() => handleMouseDown(rowIndex, colIndex)}
                                                    onMouseMove={() => handleMouseMove(rowIndex, colIndex)}
                                                    onMouseUp={() => handleMouseUp(rowIndex, colIndex)}
                                                    className={`w-16 h-16 cursor-pointer transition-all hover:opacity-90 flex items-center justify-center text-3xl select-none border-4 border-black rounded-lg relative ${
                                                        tile.component ? tile.component.color : 'bg-white hover:bg-gray-50'
                                                    }`}
                                                >
                                                    {tile.component?.icon}
                                                    {renderConnection(tile, rowIndex, colIndex)}
                                                </div>
                                            ))
                                        ))}
                                    </div>
                                </div>
                                <div className="mt-4 space-y-2">
                                    <p className="text-sm text-gray-600">
                                        {selectedComponent
                                            ? `Selected: ${selectedComponent.name}`
                                            : 'Select a component from the palette or use the eraser'}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        💡 Click to place • Click & drag to adjacent tile to connect
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        🔗 Connected tiles show pipe connectors
                                    </p>
                                </div>
                            </div>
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
        </div>
    );
};

export default TileGridCanvas;