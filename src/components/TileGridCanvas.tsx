import {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';
import SaveAsDialog from './SaveAsDialog';
import OpenFileDialog from './OpenFileDialog';
import ComponentPalette from './panels/ComponentPalette';
import InfoPanel from './panels/InfoPanel';
import TileConnection from './tile/TileConnection';
import TileStatusIndicator from './tile/TileStatusIndicator';
import {useGrid} from '../hooks/useGrid';
import {useFileOperations} from '../hooks/useFileOperations';
import {useTileLayout} from '../hooks/useTileLayout';
import {useGridInteractions} from '../hooks/useGridInteractions';
import {useTileGridFileController} from '../hooks/useTileGridFileController';
import {Component, PanelId, PanelLayoutState, PanelSide, TilePosition} from '../types';
import {COMPONENTS, CANVAS_CONFIG} from '../utils/constants';
import {getTileLabel, getVacuumDisplay} from '../utils/componentStateHelpers';
import {createValidationErrorMap, getTileStatus} from '../utils/validationHelpers';
import {getControlFlickerTiles, validateGrid} from '../services/simulationService';
import {isControllable, isValve, isVentingValve} from '../utils/componentMetadata';
import {getValveSegments, getValveSplitAxis} from '../utils/valveVisualization';

const DEFAULT_PANEL_LAYOUT: PanelLayoutState = {
    panels: {
        componentPalette: {
            side: 'left',
            minimized: false,
            order: 0
        },
        infoPanel: {
            side: 'right',
            minimized: false,
            order: 0
        }
    },
    activeTabBySide: {
        left: 'componentPalette',
        right: 'infoPanel'
    }
};

const PANEL_WIDTH_CLASS_BY_ID: Record<PanelId, string> = {
    componentPalette: 'w-40 lg:w-64',
    infoPanel: 'w-40 lg:w-80'
};

const TileGridCanvas = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerDim, setContainerDim] = useState({width: 0, height: 0});

    const [showNewFileDialog, setShowNewFileDialog] = useState(false);
    const [showSaveAsDialog, setShowSaveAsDialog] = useState(false);
    const [showOpenFileDialog, setShowOpenFileDialog] = useState(false);
    const [selectedComponent, setSelectedComponent] = useState<Component | null | undefined>(undefined);
    const [selectedTile, setSelectedTile] = useState<TilePosition | null>(null);
    const [panelLayout, setPanelLayout] = useState<PanelLayoutState>(DEFAULT_PANEL_LAYOUT);

    const gridHook = useGrid(8, 8);
    const fileOps = useFileOperations();

    const gridErrors = useMemo(() => validateGrid(gridHook.grid), [gridHook.grid]);
    const errorLookup = useMemo(() => createValidationErrorMap(gridErrors), [gridErrors]);
    const controlFlickerKeySet = useMemo(() => new Set(
        getControlFlickerTiles(gridHook.grid, gridHook.lastControlChange).map(({row, col}) => `${row},${col}`)
    ), [gridHook.grid, gridHook.lastControlChange]);
    const layout = useTileLayout(containerDim, gridHook.gridSize);

    const {
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        handleRightClick,
        handleControlClick
    } = useGridInteractions({
        gridHook,
        selectedComponent,
        setSelectedTile
    });

    const {
        handleCreateNewFile,
        handleSave,
        handleSaveAs,
        handleOpen
    } = useTileGridFileController({
        fileOps,
        gridHook,
        setShowSaveAsDialog,
        setShowOpenFileDialog,
        setSelectedComponent
    });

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


    const handleRemoveColumn = useCallback((direction: 'left' | 'right') => {
        const success = direction === 'left'
            ? gridHook.removeColumnLeft()
            : gridHook.removeColumnRight();

        if (!success) {
            alert('Cannot remove: Grid must have at least 1 column');
        }
    }, [gridHook]);

    const handleRemoveRow = useCallback((direction: 'top' | 'bottom') => {
        const success = direction === 'top'
            ? gridHook.removeRowTop()
            : gridHook.removeRowBottom();

        if (!success) {
            alert('Cannot remove: Grid must have at least 1 row');
        }
    }, [gridHook]);

    const gridStyle = useMemo(() => ({
        display: 'grid',
        gridTemplateColumns: `repeat(${gridHook.gridSize.cols}, ${layout.tileW}px)`,
        gridTemplateRows: `repeat(${gridHook.gridSize.rows}, ${layout.tileH}px)`,
        gap: `${layout.tileGap}px`,
        padding: `${CANVAS_CONFIG.INTERNAL_PADDING}px`
    }), [gridHook.gridSize.cols, gridHook.gridSize.rows, layout.tileGap, layout.tileH, layout.tileW]);

    const tileWrapperStyle = useMemo(() => ({
        width: `${layout.tileW}px`,
        height: `${layout.tileH}px`
    }), [layout.tileH, layout.tileW]);

    const tileSurfaceStyle = useMemo(() => ({
        width: '100%',
        height: '100%',
        borderWidth: `${layout.strokeWidth}px`,
        borderStyle: 'solid',
        borderColor: layout.strokeColor,
        borderRadius: `${layout.baseScale * 0.15}px`,
        padding: `${layout.tileInnerPadding}px`
    }), [layout.baseScale, layout.strokeColor, layout.strokeWidth, layout.tileInnerPadding]);

    const controlsContainerStyle = useMemo(() => ({
        fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.12))}px`,
        marginTop: 'auto'
    }), [layout.baseScale]);

    const selectedTileData = selectedTile ? gridHook.grid[selectedTile.row]?.[selectedTile.col] : null;

    const visiblePanelIdsBySide = useMemo<Record<PanelSide, PanelId[]>>(() => {
        const sides: Record<PanelSide, PanelId[]> = {
            left: [],
            right: []
        };

        (Object.entries(panelLayout.panels) as [PanelId, PanelLayoutState['panels'][PanelId]][])
            .filter(([, panel]) => !panel.minimized)
            .sort(([, a], [, b]) => a.order - b.order)
            .forEach(([panelId, panel]) => {
                sides[panel.side].push(panelId);
            });

        return sides;
    }, [panelLayout.panels]);

    const renderPanel = useCallback((panelId: PanelId) => {
        if (panelId === 'componentPalette') {
            return (
                <ComponentPalette
                    className="h-full"
                    components={COMPONENTS}
                    selectedComponent={selectedComponent}
                    onSelectComponent={setSelectedComponent}
                    onClearGrid={gridHook.clearGrid}
                />
            );
        }

        return (
            <InfoPanel
                className="h-full"
                selectedTile={selectedTile}
                tile={selectedTileData}
                validationErrors={errorLookup}
                onControlClick={(e) => selectedTile && handleControlClick(selectedTile.row, selectedTile.col, e)}
            />
        );
    }, [errorLookup, gridHook.clearGrid, handleControlClick, selectedComponent, selectedTile, selectedTileData]);

    const renderPanelsForSide = useCallback((side: PanelSide) => {
        const panelIdsForSide = visiblePanelIdsBySide[side];
        if (panelIdsForSide.length === 0) {
            return null;
        }

        const activePanelId = panelIdsForSide.includes(panelLayout.activeTabBySide[side] as PanelId)
            ? panelLayout.activeTabBySide[side] as PanelId
            : panelIdsForSide[0];

        return (
            <div
                key={`${side}-panels`}
                className={`flex-none ${PANEL_WIDTH_CLASS_BY_ID[activePanelId]} flex flex-col min-h-0`}
            >
                {panelIdsForSide.length > 1 && (
                    <div className="mb-2 bg-white rounded-lg shadow-sm p-1 flex gap-1 border border-gray-200">
                        {panelIdsForSide.map((panelId) => (
                            <button
                                key={`${side}-${panelId}-tab`}
                                onClick={() => {
                                    setPanelLayout((current) => ({
                                        ...current,
                                        activeTabBySide: {
                                            ...current.activeTabBySide,
                                            [side]: panelId
                                        }
                                    }));
                                }}
                                className={`flex-1 px-2 py-1 text-xs rounded-md border transition-colors ${
                                    panelId === activePanelId
                                        ? 'bg-blue-100 text-blue-700 border-blue-300'
                                        : 'bg-gray-100 text-gray-600 border-transparent hover:bg-gray-200'
                                }`}
                            >
                                {panelId === 'componentPalette' ? 'Tools' : 'Info'}
                            </button>
                        ))}
                    </div>
                )}
                <div className="flex-1 min-h-0">
                    {renderPanel(activePanelId)}
                </div>
            </div>
        );
    }, [panelLayout.activeTabBySide, renderPanel, visiblePanelIdsBySide]);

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

                {renderPanelsForSide('left')}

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
                        <div style={gridStyle}>
                            {gridHook.grid.map((row, rowIndex) =>
                                row.map((tile, colIndex) => {
                                    const controlLayout = layout.getControlLayout(tile);
                                    const tileStatus = getTileStatus(tile, rowIndex, colIndex, errorLookup);
                                    const visibleStatusBadgeCount =
                                        ((tileStatus.hasError && layout.showErrorIndicator ? 1 : 0) +
                                            (tileStatus.hasWarning && layout.showWarningIndicator ? 1 : 0));
                                    const statusBadgeReserve = visibleStatusBadgeCount > 0
                                        ? (visibleStatusBadgeCount * layout.statusBadgeSize) +
                                        ((visibleStatusBadgeCount - 1) * layout.statusBadgeGap) +
                                        layout.statusBadgeRightOffset +
                                        layout.labelLeftOffset
                                        : 0;

                                    const vacuumDisplay = getVacuumDisplay(tile.state.vacuum);
                                    const isRegularValve = tile.component?.id === 'valve';
                                    const valveSegments = isRegularValve
                                        ? getValveSegments(gridHook.grid, tile, rowIndex, colIndex)
                                        : [];
                                    const showValveSplitBadge = layout.showVacuumBadge && isRegularValve && valveSegments.length === 2;
                                    const showVacuumBadgeForTile = layout.showVacuumBadge && (!isValve(tile.component?.id) || isVentingValve(tile.component?.id));
                                    const isControlFlickering = controlFlickerKeySet.has(`${rowIndex},${colIndex}`);

                                    return (
                                        <div
                                            key={`${rowIndex}-${colIndex}`}
                                            className="relative"
                                            style={tileWrapperStyle}
                                        >
                                            <div
                                                onMouseDown={(e) => handleMouseDown(rowIndex, colIndex, e)}
                                                onMouseMove={() => handleMouseMove(rowIndex, colIndex)}
                                                onMouseUp={(e) => handleMouseUp(rowIndex, colIndex, e)}
                                                onContextMenu={(e) => handleRightClick(rowIndex, colIndex, e)}
                                                className={`cursor-pointer transition-all hover:brightness-95 flex flex-col items-center justify-between select-none relative z-20 ${
                                                    tile.component ? tile.component.color : 'bg-white hover:bg-gray-50'
                                                }`}
                                                style={tileSurfaceStyle}
                                            >
                                                {tile.component && layout.showLabel && (
                                                    <div
                                                        className="absolute top-1 left-1 bg-white border border-black px-1.5 py-0.5 rounded-full z-30 pointer-events-none shadow-sm"
                                                        style={{
                                                            fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.18))}px`,
                                                            maxWidth: `calc(100% - ${layout.labelLeftOffset}px - ${statusBadgeReserve}px)`,
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                            whiteSpace: 'nowrap',
                                                            fontWeight: '700',
                                                            lineHeight: '1'
                                                        }}
                                                    >
                                                        {getTileLabel(tile.component, layout.tileW < 120)}
                                                    </div>
                                                )}

                                                {tile.component && (
                                                    <TileStatusIndicator
                                                        status={tileStatus}
                                                        tileSize={layout.baseScale}
                                                        hideWarning={!layout.showWarningIndicator}
                                                        hideError={!layout.showErrorIndicator}
                                                    />
                                                )}

                                                {tile.component && (
                                                    <div
                                                        className="w-full flex items-end justify-between gap-1 z-30 mt-auto"
                                                        style={controlsContainerStyle}
                                                    >
                                                        {showValveSplitBadge && (
                                                            <div
                                                                className="rounded font-bold border border-black text-center flex-1 overflow-hidden"
                                                                style={{
                                                                    minHeight: `${layout.controlMinHeight}px`,
                                                                    display: 'flex',
                                                                    flexDirection: getValveSplitAxis(valveSegments) === 'vertical' ? 'column' : 'row',
                                                                    overflow: 'hidden'
                                                                }}
                                                            >
                                                                {valveSegments.map(({direction, vacuum}, index) => {
                                                                    const sideDisplay = getVacuumDisplay(vacuum);
                                                                    const splitAxis = getValveSplitAxis(valveSegments);
                                                                    return (
                                                                        <div
                                                                            key={`${direction}-${vacuum}`}
                                                                            className="flex-1 flex items-center justify-center"
                                                                            style={{
                                                                                fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.09))}px`,
                                                                                backgroundColor: sideDisplay.color,
                                                                                color: sideDisplay.textColor,
                                                                                borderTop: splitAxis === 'vertical' && index > 0 ? '1px solid #111827' : 'none',
                                                                                borderLeft: splitAxis === 'horizontal' && index > 0 ? '1px solid #111827' : 'none'
                                                                            }}
                                                                            title={`${direction}: ${sideDisplay.label}`}
                                                                        >
                                                                            {layout.showVacuumText ? sideDisplay.label : ''}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {showVacuumBadgeForTile && (
                                                            <div
                                                                className="px-1.5 py-0.5 rounded font-bold border border-black text-center flex-1 overflow-hidden"
                                                                style={{
                                                                    fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.1))}px`,
                                                                    minHeight: `${layout.controlMinHeight}px`,
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    overflow: 'hidden',
                                                                    backgroundColor: vacuumDisplay.color,
                                                                    color: vacuumDisplay.textColor
                                                                }}
                                                            >
                                                                {layout.showVacuumText ? (
                                                                    <span style={{
                                                                        overflow: 'hidden',
                                                                        textOverflow: 'ellipsis',
                                                                        whiteSpace: 'nowrap'
                                                                    }}>
                                                                        {vacuumDisplay.label}
                                                                    </span>
                                                                ) : ''}
                                                            </div>
                                                        )}

                                                        {controlLayout.showControlBadge && isControllable(tile.component.id) && (
                                                            <button
                                                                onClick={(e) => handleControlClick(rowIndex, colIndex, e)}
                                                                className={`rounded font-bold border border-black text-white flex items-center justify-center ${isControlFlickering ? 'control-flicker' : ''}`}
                                                                style={{
                                                                    fontSize: `${layout.controlFontSize}px`,
                                                                    minHeight: `${layout.controlMinHeight}px`,
                                                                    minWidth: `${layout.controlMinWidth}px`,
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

                                                <TileConnection
                                                    tile={tile}
                                                    rowIndex={rowIndex}
                                                    colIndex={colIndex}
                                                    gridSize={gridHook.gridSize}
                                                    strokeColor={layout.strokeColor}
                                                    strokeWidth={layout.strokeWidth}
                                                    pipeWidth={layout.pipeWidth}
                                                    pipeDepth={layout.pipeDepth}
                                                />
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                {renderPanelsForSide('right')}
            </div>

            {/* Dialogs */}
            {showNewFileDialog &&
                <NewFileDialog onClose={() => setShowNewFileDialog(false)} onCreate={handleCreateNewFile}/>}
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
                    onOpen={handleOpen}
                />
            )}
        </div>
    );
};

export default TileGridCanvas;