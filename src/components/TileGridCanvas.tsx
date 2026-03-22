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

// ─── Panel layout defaults ────────────────────────────────────────────────────

const DEFAULT_PANEL_LAYOUT: PanelLayoutState = {
    panels: {
        componentPalette: {side: 'left', minimized: false, order: 0},
        infoPanel: {side: 'right', minimized: false, order: 0}
    },
    activeTabBySide: {left: 'componentPalette', right: 'infoPanel'}
};

const PANEL_WIDTH_FULL: Record<PanelId, number> = {
    componentPalette: 220,
    infoPanel: 280
};

const PANEL_WIDTH_SM: Record<PanelId, number> = {
    componentPalette: 140,
    infoPanel: 160
};

const PANEL_WIDTH_MD: Record<PanelId, number> = {
    componentPalette: 180,
    infoPanel: 220
};

function getPanelWidth(panelId: PanelId, windowWidth: number): number {
    if (windowWidth < 768) return PANEL_WIDTH_SM[panelId];
    if (windowWidth < 1200) return PANEL_WIDTH_MD[panelId];
    return PANEL_WIDTH_FULL[panelId];
}

const PANEL_TITLE: Record<PanelId, string> = {
    componentPalette: 'Tools',
    infoPanel: 'Info'
};

const PANEL_ICON: Record<PanelId, string> = {
    componentPalette: '🧰',
    infoPanel: 'ℹ️'
};

// ─── Ghost overlay shown while dragging ──────────────────────────────────────

interface DragState {
    panelId: PanelId;
    x: number;
    y: number;
}

// ─── Drop-zone highlight side ─────────────────────────────────────────────────

const RAIL_WIDTH = 40; // px — the icon sidebar strip width

// ─────────────────────────────────────────────────────────────────────────────

const TileGridCanvas = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mainContentRef = useRef<HTMLDivElement>(null);
    const [containerDim, setContainerDim] = useState({width: 0, height: 0});
    const [windowWidth, setWindowWidth] = useState(window.innerWidth);
    const [showNewFileDialog, setShowNewFileDialog] = useState(false);
    const [showSaveAsDialog, setShowSaveAsDialog] = useState(false);
    const [showOpenFileDialog, setShowOpenFileDialog] = useState(false);
    const [selectedComponent, setSelectedComponent] = useState<Component | null | undefined>(undefined);
    const [selectedTile, setSelectedTile] = useState<TilePosition | null>(null);
    const [panelLayout, setPanelLayout] = useState<PanelLayoutState>(DEFAULT_PANEL_LAYOUT);

    // Pointer-based drag state (replaces HTML5 drag which is unreliable for docking)
    const [dragState, setDragState] = useState<DragState | null>(null);
    const [dropPreviewSide, setDropPreviewSide] = useState<PanelSide | null>(null);
    const dragStateRef = useRef<DragState | null>(null);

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
    } = useGridInteractions({gridHook, selectedComponent, setSelectedTile});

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
        const el = containerRef.current;
        if (!el) return;

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) {
                setContainerDim({
                    width: entry.contentRect.width,
                    height: entry.contentRect.height
                });
            }
        });

        observer.observe(el);
        // Seed initial size
        setContainerDim({width: el.clientWidth, height: el.clientHeight});

        return () => observer.disconnect();
    }, []);

    useLayoutEffect(() => {
        const onResize = () => setWindowWidth(window.innerWidth);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    const handleRemoveColumn = useCallback((direction: 'left' | 'right') => {
        const success = direction === 'left' ? gridHook.removeColumnLeft() : gridHook.removeColumnRight();
        if (!success) alert('Cannot remove: Grid must have at least 1 column');
    }, [gridHook]);

    const handleRemoveRow = useCallback((direction: 'top' | 'bottom') => {
        const success = direction === 'top' ? gridHook.removeRowTop() : gridHook.removeRowBottom();
        if (!success) alert('Cannot remove: Grid must have at least 1 row');
    }, [gridHook]);

    // ── Grid styles ────────────────────────────────────────────────────────────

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

    // ── Panel layout helpers ───────────────────────────────────────────────────

    const panelIdsBySide = useMemo<Record<PanelSide, PanelId[]>>(() => {
        const sides: Record<PanelSide, PanelId[]> = {left: [], right: []};
        (Object.entries(panelLayout.panels) as [PanelId, PanelLayoutState['panels'][PanelId]][])
            .sort(([, a], [, b]) => a.order - b.order)
            .forEach(([id, panel]) => sides[panel.side].push(id));
        return sides;
    }, [panelLayout.panels]);

    const movePanelToSide = useCallback((panelId: PanelId, targetSide: PanelSide) => {
        setPanelLayout(current => {
            const targetOrder = Object.entries(current.panels)
                .filter(([id, p]) => p.side === targetSide && id !== panelId).length;
            return {
                ...current,
                panels: {
                    ...current.panels,
                    [panelId]: {...current.panels[panelId], side: targetSide, minimized: false, order: targetOrder}
                },
                activeTabBySide: {...current.activeTabBySide, [targetSide]: panelId}
            };
        });
    }, []);

    const handlePanelIconClick = useCallback((panelId: PanelId) => {
        setPanelLayout(current => {
            const panel = current.panels[panelId];
            const side = panel.side;
            const isCurrentlyShown = current.activeTabBySide[side] === panelId && !panel.minimized;

            if (isCurrentlyShown) {
                // Clicking the active visible icon → minimize it and clear active pointer
                // so the content area collapses entirely instead of falling back to another panel
                return {
                    ...current,
                    panels: {
                        ...current.panels,
                        [panelId]: {...panel, minimized: true}
                    },
                    activeTabBySide: {
                        ...current.activeTabBySide,
                        [side]: null as unknown as PanelId
                    }
                };
            } else {
                // Clicking any other icon → show that panel, unminimize it
                return {
                    ...current,
                    panels: {
                        ...current.panels,
                        [panelId]: {...panel, minimized: false}
                    },
                    activeTabBySide: {
                        ...current.activeTabBySide,
                        [side]: panelId
                    }
                };
            }
        });
    }, []);

    // ── Pointer-based drag & drop ──────────────────────────────────────────────

    const getSideFromClientX = useCallback((clientX: number): PanelSide => {
        if (!mainContentRef.current) return 'left';
        const bounds = mainContentRef.current.getBoundingClientRect();
        return clientX < bounds.left + bounds.width / 2 ? 'left' : 'right';
    }, []);

    const startDrag = useCallback((panelId: PanelId, e: React.PointerEvent) => {
        // Don't start a panel drag if the user is clicking (not dragging)
        const startX = e.clientX;
        const startY = e.clientY;
        let moved = false;

        const state: DragState = {panelId, x: startX, y: startY};
        dragStateRef.current = null; // not yet committed

        const onMove = (ev: PointerEvent) => {
            const dx = Math.abs(ev.clientX - startX);
            const dy = Math.abs(ev.clientY - startY);
            if (!moved && (dx > 6 || dy > 6)) {
                moved = true;
                dragStateRef.current = state;
                setDragState({panelId, x: ev.clientX, y: ev.clientY});
            }
            if (moved) {
                dragStateRef.current = {panelId, x: ev.clientX, y: ev.clientY};
                setDragState({panelId, x: ev.clientX, y: ev.clientY});
                const side = getSideFromClientX(ev.clientX);
                setDropPreviewSide(side);
            }
        };

        const onUp = (ev: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (moved) {
                const targetSide = getSideFromClientX(ev.clientX);
                movePanelToSide(panelId, targetSide);
            }
            dragStateRef.current = null;
            setDragState(null);
            setDropPreviewSide(null);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [getSideFromClientX, movePanelToSide]);

    // ── Render helpers ─────────────────────────────────────────────────────────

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

    /**
     * Renders the IntelliJ-style sidebar rail + panel for one side.
     *
     * Layout (left side):  [rail | panel-content]
     * Layout (right side): [panel-content | rail]
     *
     * The rail contains one icon-button per panel. Clicking toggles show/hide
     * for that panel on this side. Dragging an icon moves the whole panel to
     * the opposite side.
     */
    const renderSide = useCallback((side: PanelSide) => {
        const panelIds = panelIdsBySide[side];
        if (panelIds.length === 0) return null;

        const activePanelId = (() => {
            const preferred = panelLayout.activeTabBySide[side] as PanelId | null;
            // If the user explicitly closed the panel (null or minimized), show nothing.
            // Do NOT fall back to another panel — that causes the wrong panel to appear.
            if (!preferred) return null;
            const panel = panelLayout.panels[preferred];
            if (panel && panel.side === side && !panel.minimized) return preferred;
            return null;
        })();

        const showContent = activePanelId !== null;
        const contentWidth = activePanelId ? getPanelWidth(activePanelId, windowWidth) : 0;
        const isRight = side === 'right';
        const isDropTarget = dragState !== null && dropPreviewSide === side;

        const rail = (
            <div
                className={`
                    flex-none flex flex-col items-center gap-1 py-2 px-1
                    bg-white border-gray-200
                    ${isRight ? 'border-l' : 'border-r'}
                    transition-colors
                    ${isDropTarget ? 'bg-blue-50' : ''}
                `}
                style={{width: RAIL_WIDTH}}
            >
                {panelIds.map(panelId => {
                    const visible = !panelLayout.panels[panelId].minimized && panelId === activePanelId;
                    return (
                        <button
                            key={panelId}
                            title={`${PANEL_TITLE[panelId]} — drag to move`}
                            onPointerDown={(e) => {
                                e.preventDefault();
                                startDrag(panelId, e);
                            }}
                            onClick={() => handlePanelIconClick(panelId)}
                            className={`
                                relative w-8 h-8 rounded flex items-center justify-center text-base
                                cursor-pointer select-none transition-all
                                ${visible
                                ? 'bg-blue-100 text-blue-700 shadow-sm'
                                : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'
                            }
                            `}
                        >
                            {PANEL_ICON[panelId]}
                            {visible && (
                                <span
                                    className={`absolute top-1.5 bottom-1.5 w-0.5 rounded-full bg-blue-500 ${isRight ? 'right-0' : 'left-0'}`}
                                />
                            )}
                        </button>
                    );
                })}

                {isDropTarget && (
                    <div className="mt-auto mb-2 text-[9px] text-blue-500 text-center leading-tight px-1">
                        Drop here
                    </div>
                )}
            </div>
        );

        const content = showContent && activePanelId ? (
            <div
                className="flex-none flex flex-col min-h-0"
                style={{width: contentWidth}}
            >
                {/* Panel content — padding only on the canvas-facing side */}
                <div className={`flex-1 min-h-0 ${isRight ? 'pr-0 pl-2 py-2' : 'pl-0 pr-2 py-2'}`}>
                    {renderPanel(activePanelId)}
                </div>
            </div>
        ) : null;

        return (
            <div
                key={side}
                className={`flex-none flex min-h-0 ${isRight ? 'flex-row-reverse' : 'flex-row'}`}
            >
                {rail}
                {content}
            </div>
        );
    }, [
        panelIdsBySide,
        panelLayout,
        dragState,
        dropPreviewSide,
        startDrag,
        handlePanelIconClick,
        renderPanel,
        windowWidth
    ]);

    // ─────────────────────────────────────────────────────────────────────────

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
            <div
                ref={mainContentRef}
                className="flex-1 flex min-h-0 overflow-hidden bg-gray-100"
            >
                {renderSide('left')}

                {/* Grid Canvas */}
                <div className={`
                    flex-1 flex flex-col min-w-0 bg-white rounded-lg shadow-lg p-4 my-2
                    transition-all
                    ${dropPreviewSide ? 'ring-2 ring-blue-300 ring-offset-1' : ''}
                `}>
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

                {renderSide('right')}
            </div>

            {/* Drag ghost overlay — follows cursor while dragging a panel icon */}
            {dragState && (
                <div
                    className="fixed pointer-events-none z-50 bg-white border border-blue-400 rounded-lg px-3 py-2 text-gray-700 text-sm shadow-2xl flex items-center gap-2 opacity-95"
                    style={{
                        left: dragState.x + 12,
                        top: dragState.y - 16,
                        transform: 'none'
                    }}
                >
                    <span>{PANEL_ICON[dragState.panelId]}</span>
                    <span>{PANEL_TITLE[dragState.panelId]}</span>
                    <span className="text-[10px] text-blue-500 ml-1">
                        → {dropPreviewSide ?? '…'}
                    </span>
                </div>
            )}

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