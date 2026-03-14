import { useState, useRef, useLayoutEffect } from 'react';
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
import { getTileLabel, getVacuumDisplay } from '../utils/componentStateHelpers';
import { getTileStatus } from '../utils/validationHelpers';

const TileGridCanvas = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerDim, setContainerDim] = useState({ width: 0, height: 0 });

    const [showNewFileDialog, setShowNewFileDialog] = useState(false);
    const [showSaveAsDialog, setShowSaveAsDialog] = useState(false);
    const [showOpenFileDialog, setShowOpenFileDialog] = useState(false);
    const [selectedComponent, setSelectedComponent] = useState<Component | null | undefined>(null);
    const [selectedTile, setSelectedTile] = useState<TilePosition | null>(null);

    // Custom hooks
    const gridHook = useGrid(8, 8);
    const fileOps = useFileOperations();

    // Measure container
    useLayoutEffect(() => {
        const updateSize = () => {
            if (containerRef.current) {
                setContainerDim({
                    width: containerRef.current.clientWidth,
                    height: containerRef.current.clientHeight
                });
            }
        };
        window.addEventListener('resize', updateSize);
        updateSize();
        return () => window.removeEventListener('resize', updateSize);
    }, []);

    // Dynamic tile size
    const calculateDynamicTileSize = () => {
        const { cols, rows } = gridHook.gridSize;
        // We must subtract the padding and ALL gaps before dividing
        const totalGapW = (cols - 1) * CANVAS_CONFIG.ESTIMATED_GAP;
        const totalGapH = (rows - 1) * CANVAS_CONFIG.ESTIMATED_GAP;
        const totalPadding = CANVAS_CONFIG.INTERNAL_PADDING * 2;

        // Use floor to ensure we don't exceed the container by sub-pixels
        const w = Math.floor((containerDim.width - totalPadding - totalGapW) / cols);
        const h = Math.floor((containerDim.height - totalPadding - totalGapH) / rows);

        // Ensure tiles don't disappear if window is tiny
        return {
            w: Math.max(6, w),
            h: Math.max(6, h)
        };
    };

    const { w: tileW, h: tileH } = calculateDynamicTileSize();

    const showWarningIndicator = tileW >= 55 && tileH >= 54;
    const showErrorIndicator = tileW >= 55 && tileH >= 54;
    const showLabel = tileW >= 30;
    const showVacuumBadge = tileW >= 18 && tileH >= 40;
    const showVacuumText = tileW >= 62 && tileH >= 46;
    const controlFontSize = Math.max(6, Math.floor(Math.min(tileW, tileH) * 0.1));
    const controlMinHeight = Math.max(14, Math.floor(Math.min(tileW, tileH) * 0.50));
    const controlMinWidth = Math.max(14, Math.floor(Math.min(tileW, tileH) * 0.50));
    const controlHorizontalPadding = 6;
    const controlGap = 4;
    const tileInnerPadding = Math.max(2, Math.min(tileW, tileH) * 0.05);
    const controlHeightFits = tileH >= 46;
    const availableBottomWidth = Math.max(0, tileW - (tileInnerPadding * 2));

    const estimateTextWidth = (text: string, fontSize: number) => {
        const averageCharacterWidth = fontSize * 0.62;
        return Math.ceil(text.length * averageCharacterWidth);
    };

    const controlTextCandidates = ['ON', 'OFF', 'OPEN', 'CLOSED'];
    const largestControlTextWidth = Math.max(...controlTextCandidates.map((text) => estimateTextWidth(text, controlFontSize)));
    const controlWithTextWidth = Math.max(
        controlMinWidth,
        largestControlTextWidth + (controlHorizontalPadding * 2)
    );

    const getControlLayout = (tile: (typeof gridHook.grid)[number][number]) => {
        const vacuumBadgeMinWidth = showVacuumBadge
            ? (showVacuumText
                ? Math.max(
                    controlMinWidth,
                    estimateTextWidth(getVacuumDisplay(tile.state.vacuum).label, controlFontSize) + 12
                )
                : controlMinWidth)
            : 0;

        const requiredBottomWidthWithText =
            vacuumBadgeMinWidth + (showVacuumBadge ? controlGap : 0) + controlWithTextWidth;
        const requiredBottomWidthCompact =
            vacuumBadgeMinWidth + (showVacuumBadge ? controlGap : 0) + controlMinWidth;

        const showControlWithText = controlHeightFits && requiredBottomWidthWithText <= availableBottomWidth;
        const showControlCompact = !showControlWithText && controlHeightFits && requiredBottomWidthCompact <= availableBottomWidth;

        return {
            showControlBadge: showControlWithText || showControlCompact,
            showControlText: showControlWithText
        };
    };

    // Visual scaling
    // We use Math.min(tileW, tileH) as a base for scaling strokes and fonts
    const strokeColor = '#1a1a1a';
    const baseScale = Math.min(tileW, tileH);
    const strokeWidth = Math.max(1, Math.floor(baseScale * 0.05));
    const tileGap = CANVAS_CONFIG.ESTIMATED_GAP;
    const pipeWidth = Math.max(4, Math.floor(baseScale * 0.25));
    const pipeDepth = strokeWidth + (tileGap / 2) + 2;
    const labelLeftOffset = 4;
    const statusBadgeSize = Math.max(16, baseScale * 0.2);
    const statusBadgeRightOffset = 4;
    const statusBadgeGap = 4;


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
    const handleControlClick = (row: number, col: number, e: React.MouseEvent) => {
        e.stopPropagation();
        gridHook.toggleControl(row, col);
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

    const handleSaveAs = async (filePath: string) => {
        // 1. Tell the file service to save the current grid to this new path
        const success = await fileOps.saveFile(gridHook.grid, filePath);

        if (success) {
            setShowSaveAsDialog(false);
        }
    };

    const handleOpen = async (filePath: string) => {
        try {
            // 1. Use the service via the hook to load the data
            const result = await fileOps.loadFile(filePath);

            // 2. Update the grid state with the loaded data
            gridHook.setGrid(result.grid);
            gridHook.setGridSize({ rows: result.height, cols: result.width });

            // 3. Close the dialog
            setShowOpenFileDialog(false);
        } catch (error) {
            console.error("Failed to load file:", error);
            alert("Could not load the file. Check the console for details.");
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
        <div className="h-screen flex flex-col overflow-hidden bg-gray-100">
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

            {/* Main Content */}
            <div className="flex-1 flex min-h-0 p-4 gap-4 overflow-hidden items-stretch">

                {/* Component Palette */}
                <div className="flex-none w-40 lg:w-64 flex flex-col">
                    <ComponentPalette
                        className="h-full"
                        components={COMPONENTS}
                        selectedComponent={selectedComponent}
                        onSelectComponent={setSelectedComponent}
                        onClearGrid={gridHook.clearGrid}
                    />
                </div>

                {/* Grid Canvas */}
                <div className="flex-1 flex flex-col min-w-0 bg-white rounded-lg shadow-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-lg font-semibold text-gray-700">System Diagram</h2>
                        {fileOps.currentFileName && (
                            <div className="text-xs text-gray-600">
                                <span className="font-semibold">File:</span> {fileOps.currentFileName}.json
                            </div>
                        )}
                    </div>

                    <div
                        ref={containerRef}
                        className="flex-1 bg-gray-200 rounded-lg overflow-hidden flex items-center justify-center"
                    >
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: `repeat(${gridHook.gridSize.cols}, ${tileW}px)`,
                                gridTemplateRows: `repeat(${gridHook.gridSize.rows}, ${tileH}px)`,
                                gap: `${tileGap}px`,
                                padding: `${CANVAS_CONFIG.INTERNAL_PADDING}px`,
                            }}
                        >
                            {gridHook.grid.map((row, rowIndex) =>
                                row.map((tile, colIndex) => {
                                    const controlLayout = getControlLayout(tile);
                                    const tileStatus = getTileStatus(tile, rowIndex, colIndex, gridHook.grid);
                                    const visibleStatusBadgeCount =
                                        (tileStatus.hasError && showErrorIndicator ? 1 : 0) +
                                        (tileStatus.hasWarning && showWarningIndicator ? 1 : 0);
                                    const statusBadgeReserve =
                                        visibleStatusBadgeCount > 0
                                            ? (visibleStatusBadgeCount * statusBadgeSize) +
                                            ((visibleStatusBadgeCount - 1) * statusBadgeGap) +
                                            statusBadgeRightOffset +
                                            labelLeftOffset
                                            : 0;

                                    return (
                                    <div
                                        key={`${rowIndex}-${colIndex}`}
                                        className="relative"
                                        style={{ width: `${tileW}px`, height: `${tileH}px` }}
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
                                                borderRadius: `${baseScale * 0.15}px`,
                                                padding: `${tileInnerPadding}px`
                                            }}
                                        >
                                            {/* Label */}
                                            {tile.component && showLabel && (
                                                <div
                                                    className="absolute top-1 left-1 bg-white border border-black px-1.5 py-0.5 rounded-full z-30 pointer-events-none shadow-sm"
                                                    style={{
                                                        fontSize: `${Math.max(6, Math.floor(baseScale * 0.18))}px`,
                                                        maxWidth: `calc(100% - ${labelLeftOffset}px - ${statusBadgeReserve}px)`,
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis',
                                                        whiteSpace: 'nowrap',
                                                        fontWeight: '700',
                                                        lineHeight: '1'
                                                    }}
                                                >
                                                    {getTileLabel(tile.component, tileW < 120)}
                                                </div>
                                            )}

                                            {/* Status */}
                                            {tile.component && (
                                                <TileStatusIndicator
                                                    status={tileStatus}                                                    tileSize={baseScale}
                                                    hideWarning={!showWarningIndicator}
                                                    hideError={!showErrorIndicator}
                                                />
                                            )}

                                            {/* Controls */}
                                            {tile.component && (
                                                <div
                                                    className="w-full flex items-end justify-between gap-1 z-30 mt-auto"
                                                    style={{
                                                        fontSize: `${Math.max(6, Math.floor(baseScale * 0.12))}px`,
                                                        marginTop: 'auto'
                                                    }}
                                                >
                                                    {showVacuumBadge && (
                                                        <div
                                                            className="px-1.5 py-0.5 rounded font-bold border border-black text-center flex-1 overflow-hidden"                                                            style={{
                                                                fontSize: `${Math.max(6, Math.floor(baseScale * 0.1))}px`,
                                                                minHeight: `${Math.max(14, Math.floor(baseScale * 0.50))}px`,
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                overflow: 'hidden',
                                                                backgroundColor: getVacuumDisplay(tile.state.vacuum).color,
                                                                color: getVacuumDisplay(tile.state.vacuum).textColor

                                                            }}
                                                        >
                                                            {showVacuumText ? (
                                                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                    {getVacuumDisplay(tile.state.vacuum).label}
                                                                </span>
                                                            ) : ''}
                                                        </div>
                                                    )}

                                                    {controlLayout.showControlBadge && (['pumping-stand','hv-pump','fore-vacuum','valve','venting-valve'].includes(tile.component.id)) && (
                                                        <button
                                                            onClick={(e) => handleControlClick(rowIndex, colIndex, e)}
                                                            className="rounded font-bold border border-black text-white flex items-center justify-center"
                                                            style={{
                                                                fontSize: `${controlFontSize}px`,
                                                                minHeight: `${controlMinHeight}px`,
                                                                minWidth: `${controlMinWidth}px`,
                                                                padding: controlLayout.showControlText ? '2px 6px' : '2px',
                                                                lineHeight: 1,
                                                                backgroundColor:
                                                                    (tile.state.control === 'on' || tile.state.control === 'open')
                                                                        ? '#22c55e'
                                                                        : '#ef4444'
                                                            }}
                                                        >
                                                            {controlLayout.showControlText
                                                                ? (tile.state.control === 'on' ? 'ON'
                                                                    : tile.state.control === 'off' ? 'OFF'
                                                                        : tile.state.control === 'open' ? 'OPEN'
                                                                            : 'CLOSED')
                                                                : ''}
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
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                {/* Info Panel */}
                <div className="flex-none w-40 lg:w-80 flex flex-col">
                    <InfoPanel
                        className="h-full"
                        selectedTile={selectedTile}
                        tile={selectedTile ? gridHook.grid[selectedTile.row]?.[selectedTile.col] : null}
                        grid={gridHook.grid}
                        onControlClick={(e) => selectedTile && handleControlClick(selectedTile.row, selectedTile.col, e)}
                    />
                </div>
            </div>

            {/* Dialogs */}
            {showNewFileDialog && <NewFileDialog onClose={() => setShowNewFileDialog(false)} onCreate={handleCreateNewFile} />}
            {showSaveAsDialog && (
                <SaveAsDialog
                    initialFileName={fileOps.currentFileName || 'untitled'}
                    onClose={() => setShowSaveAsDialog(false)}
                    onSaveAs={(path) => handleSaveAs(path)} // Receives the path from the dialog
                />
            )}
            {showOpenFileDialog && (
                <OpenFileDialog
                    onClose={() => setShowOpenFileDialog(false)}
                    // Pass the path from the dialog to handleOpen
                    onOpen={(path) => handleOpen(path)}
                />
            )}
        </div>
    );
};

export default TileGridCanvas;