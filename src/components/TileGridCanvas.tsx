import { useState } from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';
import SaveAsDialog from './SaveAsDialog';
import OpenFileDialog from './OpenFileDialog';
import ComponentPalette from './panels/ComponentPalette';
import InfoPanel from './panels/InfoPanel';
import TileConnection from './tile/TileConnection';
import TileStatusIndicator from './tile/TileStatusIndicator';
import { useGrid } from '../hooks/useGrid';
import { useFileOperations } from '../hooks/useFileOperations';
import { Component, TilePosition } from '../types';
import { COMPONENTS, CANVAS_CONFIG } from '../utils/constants';
import { calculateTileSize } from '../utils/gridHelpers';
import { getTileStatus } from '../utils/validationHelpers';

const TileGridCanvas = () => {
    const [showNewFileDialog, setShowNewFileDialog] = useState(false);
    const [showSaveAsDialog, setShowSaveAsDialog] = useState(false);
    const [showOpenFileDialog, setShowOpenFileDialog] = useState(false);
    const [selectedComponent, setSelectedComponent] = useState<Component | null | undefined>(null);
    const [selectedTile, setSelectedTile] = useState<TilePosition | null>(null);

    // Custom hooks
    const gridHook = useGrid(8, 8);
    const fileOps = useFileOperations();

    // Calculate tile sizing
    const tileSize = calculateTileSize(
        gridHook.gridSize,
        CANVAS_CONFIG.WIDTH,
        CANVAS_CONFIG.HEIGHT,
        CANVAS_CONFIG.INTERNAL_PADDING,
        CANVAS_CONFIG.ESTIMATED_GAP
    );

    // Dynamic visual calculations
    const strokeColor = '#1a1a1a';
    const strokeWidth = Math.max(1, Math.floor(tileSize * 0.05));
    const tileGap = Math.max(2, Math.floor(tileSize * 0.08));
    const pipeWidth = Math.max(8, Math.floor(tileSize * 0.25));
    const pipeDepth = strokeWidth + (tileGap / 2) + 2;

    // Mouse handlers
    const handleMouseDown = (row: number, col: number) => {
        gridHook.setDragStart({ row, col });
        gridHook.setIsDragging(false);
    };

    const handleMouseMove = (row: number, col: number) => {
        if (gridHook.dragStart && (gridHook.dragStart.row !== row || gridHook.dragStart.col !== col)) {
            gridHook.setIsDragging(true);
        }
    };

    const handleMouseUp = (row: number, col: number) => {
        if (!gridHook.dragStart) return;

        if (gridHook.isDragging && (gridHook.dragStart.row !== row || gridHook.dragStart.col !== col)) {
            gridHook.toggleConnection(gridHook.dragStart.row, gridHook.dragStart.col, row, col);
        } else if (!gridHook.isDragging && selectedComponent !== undefined) {
            gridHook.placeComponent(row, col, selectedComponent);
        }

        gridHook.setDragStart(null);
        gridHook.setIsDragging(false);
    };

    const handleRightClick = (row: number, col: number, e: React.MouseEvent) => {
        e.preventDefault();
        setSelectedTile({ row, col });
    };

    // Control handlers
    const handleVacuumClick = (row: number, col: number, e: React.MouseEvent) => {
        e.stopPropagation();
        const tile = gridHook.grid[row][col];
        if (!tile.component) return;

        gridHook.updateTileState(row, col, {
            vacuum: tile.state.vacuum === 'air' ? 'vacuum' : 'air'
        });
    };

    const handleControlClick = (row: number, col: number, e: React.MouseEvent) => {
        e.stopPropagation();
        const tile = gridHook.grid[row][col];
        if (!tile.component) return;

        const componentId = tile.component.id;

        if (['pumping-stand', 'hv-pump', 'fore-vacuum'].includes(componentId)) {
            gridHook.updateTileState(row, col, {
                control: tile.state.control === 'on' ? 'off' : 'on'
            });
        } else if (['valve', 'venting-valve'].includes(componentId)) {
            gridHook.updateTileState(row, col, {
                control: tile.state.control === 'open' ? 'closed' : 'open'
            });
        }
    };

    // File operations
    const handleCreateNewFile = (fileName: string, width: number, height: number, fullPath: string) => {
        console.log('Creating new file:', { fileName, width, height, path: fullPath });
        fileOps.createNewFile(fileName, fullPath);
        gridHook.resetGrid(height, width);
        setSelectedComponent(undefined as any);
    };

    const handleSave = async () => {
        await fileOps.saveFile(gridHook.grid);
    };

    const handleSaveAs = async (fileName: string, fullPath: string) => {
        fileOps.setCurrentFileName(fileName);
        fileOps.setCurrentFilePath(fullPath);
        await fileOps.saveFile(gridHook.grid, fullPath);
    };

    const handleOpen = async (filePath: string) => {
        try {
            const result = await fileOps.loadFile(filePath);

            // 1. Update the grid dimensions
            gridHook.setGridSize({ rows: result.height, cols: result.width });

            // 2. Set the actual data from the file
            gridHook.setGrid(result.grid);

            // 3. Clear UI selections
            setSelectedComponent(undefined as any);
            setSelectedTile(null);
        } catch (error) {
            console.error('Error opening file:', error);
            alert('Failed to open file: ' + error);
        }
    };

    // Grid manipulation handlers
    const handleRemoveColumn = (direction: 'left' | 'right') => {
        const success = direction === 'left'
            ? gridHook.removeColumnLeft()
            : gridHook.removeColumnRight();

        if (!success) {
            alert('Cannot remove: Grid must have at least 1 column');
        }
    };

    const handleRemoveRow = (direction: 'top' | 'bottom') => {
        const success = direction === 'top'
            ? gridHook.removeRowTop()
            : gridHook.removeRowBottom();

        if (!success) {
            alert('Cannot remove: Grid must have at least 1 row');
        }
    };

    return (
        <div className="h-screen flex flex-col">
            <Header
                onNew={() => setShowNewFileDialog(true)}
                onOpen={() => setShowOpenFileDialog(true)}
                onSave={handleSave}
                onSaveAs={() => setShowSaveAsDialog(true)}
                onAddColumnLeft={gridHook.addColumnLeft}
                onAddColumnRight={gridHook.addColumnRight}
                onAddRowTop={gridHook.addRowTop}
                onAddRowBottom={gridHook.addRowBottom}
                onRemoveColumnLeft={() => handleRemoveColumn('left')}
                onRemoveColumnRight={() => handleRemoveColumn('right')}
                onRemoveRowTop={() => handleRemoveRow('top')}
                onRemoveRowBottom={() => handleRemoveRow('bottom')}
            />

            <div className="flex-1 bg-gray-100 p-8 overflow-auto">
                <div className="max-w-7xl mx-auto">
                    <div className="flex items-center justify-between mb-6">
                        <h1 className="text-3xl font-bold text-gray-800">Vacuum System Designer</h1>
                        {fileOps.currentFileName && (
                            <div className="text-sm text-gray-600">
                                <span className="font-semibold">File:</span> {fileOps.currentFileName}.json
                            </div>
                        )}
                    </div>

                    <div className="flex gap-8">
                        {/* Component Palette */}
                        <ComponentPalette
                            components={COMPONENTS}
                            selectedComponent={selectedComponent}
                            onSelectComponent={setSelectedComponent}
                            onClearGrid={gridHook.clearGrid}
                        />

                        {/* Grid Canvas */}
                        <div className="flex-1">
                            <div className="bg-white rounded-lg shadow-lg p-6 flex flex-col items-center">
                                <h2 className="text-xl font-semibold mb-4 text-gray-700 self-start">System Diagram</h2>

                                <div
                                    className="bg-gray-200 rounded-lg flex items-center justify-center overflow-hidden border border-gray-300"
                                    style={{ width: `${CANVAS_CONFIG.WIDTH}px`, height: `${CANVAS_CONFIG.HEIGHT}px` }}
                                >
                                    <div
                                        className="bg-gray-400 relative shadow-xl"
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: `repeat(${gridHook.gridSize.cols}, ${tileSize}px)`,
                                            gridTemplateRows: `repeat(${gridHook.gridSize.rows}, ${tileSize}px)`,
                                            gap: `${tileGap}px`,
                                            padding: `${CANVAS_CONFIG.INTERNAL_PADDING}px`,
                                            width: 'fit-content',
                                            height: 'fit-content',
                                            overflow: 'visible',
                                            borderRadius: `${Math.max(12, tileSize * 0.2)}px`
                                        }}
                                    >
                                        {gridHook.grid.map((row, rowIndex) => (
                                            row.map((tile, colIndex) => (
                                                <div
                                                    key={`${rowIndex}-${colIndex}`}
                                                    className="relative"
                                                    style={{ width: `${tileSize}px`, height: `${tileSize}px` }}
                                                >
                                                    <div
                                                        onMouseDown={() => handleMouseDown(rowIndex, colIndex)}
                                                        onMouseMove={() => handleMouseMove(rowIndex, colIndex)}
                                                        onMouseUp={() => handleMouseUp(rowIndex, colIndex)}
                                                        onContextMenu={(e) => handleRightClick(rowIndex, colIndex, e)}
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
                                                                    maxWidth: '60%',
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

                                                        {/* Warning and Error Indicators */}
                                                        {tile.component && (
                                                            <TileStatusIndicator
                                                                status={getTileStatus(tile)}
                                                                tileSize={tileSize}
                                                            />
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

                                                        {/* Connections */}
                                                        <TileConnection
                                                            tile={tile}
                                                            rowIndex={rowIndex}
                                                            colIndex={colIndex}
                                                            gridSize={gridHook.gridSize}
                                                            strokeColor={strokeColor}
                                                            strokeWidth={strokeWidth}
                                                            pipeWidth={pipeWidth}
                                                            pipeDepth={pipeDepth}
                                                        />
                                                    </div>
                                                </div>
                                            ))
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Info Panel */}
                        <InfoPanel
                            selectedTile={selectedTile}
                            tile={selectedTile ? gridHook.grid[selectedTile.row]?.[selectedTile.col] : null}
                            onVacuumClick={(e) => selectedTile && handleVacuumClick(selectedTile.row, selectedTile.col, e)}
                            onControlClick={(e) => selectedTile && handleControlClick(selectedTile.row, selectedTile.col, e)}
                        />
                    </div>
                </div>
            </div>

            {/* Dialogs */}
            {showNewFileDialog && (
                <NewFileDialog
                    onClose={() => setShowNewFileDialog(false)}
                    onCreate={handleCreateNewFile}
                />
            )}

            {showSaveAsDialog && (
                <SaveAsDialog
                    initialFileName={fileOps.currentFileName || 'untitled'}
                    onClose={() => setShowSaveAsDialog(false)}
                    onSaveAs={handleSaveAs}
                />
            )}

            {showOpenFileDialog && (
                <OpenFileDialog
                    onClose={() => setShowOpenFileDialog(false)}
                    onOpen={(fileName, width, height, filePath) => handleOpen(filePath)}
                />
            )}
        </div>
    );
};

export default TileGridCanvas;