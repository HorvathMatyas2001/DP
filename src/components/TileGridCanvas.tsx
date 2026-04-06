import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';
import SaveAsDialog from './SaveAsDialog';
import OpenFileDialog from './OpenFileDialog';
import ComponentPalette from './panels/ComponentPalette';
import InfoPanel from './panels/InfoPanel';
import TileGrid from './grid/TileGrid';
import {useGrid} from '../hooks/useGrid';
import {useFileOperations} from '../hooks/useFileOperations';
import {useTileLayout} from '../hooks/useTileLayout';
import {useGridInteractions} from '../hooks/useGridInteractions';
import {useTileGridFileController} from '../hooks/useTileGridFileController';
import {usePanelDragDrop, DEFAULT_PANEL_LAYOUT, getPanelWidth, PANEL_TITLE, PANEL_ICON, RAIL_WIDTH} from '../hooks/usePanelDragDrop';
import {AppMode, Component, PanelId, PanelLayoutState, PanelSide, TilePosition} from '../types';
import {COMPONENTS, DIMENSION_LIMITS} from '../utils/constants';
import {createValidationErrorMap, hasGridBlockers, getTileStatus} from '../utils/validationHelpers';
import {getControlFlickerTiles, validateGrid} from '../services/simulationService';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';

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
    const [appMode, setAppMode] = useState<AppMode>('editor');

    /**
     * The set of tile keys ("row,col") that had errors/warnings at the exact
     * moment the user clicked play and was blocked. Only these tiles get a red
     * border — tiles placed after the attempt are never included.
     * A key is pruned automatically when that tile's issues are resolved.
     * The set is cleared when the simulation starts successfully.
     */
    const [blockedTileKeys, setBlockedTileKeys] = useState<Set<string>>(new Set());

    const gridHook = useGrid(8, 8);
    const fileOps = useFileOperations();

    const gridErrors = useMemo(() => validateGrid(gridHook.grid), [gridHook.grid]);
    const errorLookup = useMemo(() => createValidationErrorMap(gridErrors), [gridErrors]);
    const layout = useTileLayout(containerDim, gridHook.gridSize);

    const canRunSimulation = useMemo(
        () => !hasGridBlockers(gridHook.grid, errorLookup),
        [gridHook.grid, errorLookup]
    );

    // Prune keys from blockedTileKeys whose tile no longer has any issues.
    // This makes individual red borders disappear as components are fixed/removed,
    // without touching tiles that still have problems or tiles added later.
    useEffect(() => {
        if (blockedTileKeys.size === 0) return;
        setBlockedTileKeys(prev => {
            const next = new Set<string>();
            prev.forEach(key => {
                const [row, col] = key.split(',').map(Number);
                const tile = gridHook.grid[row]?.[col];
                // Keep the key (border stays) only if the tile still has issues
                if (tile && getTileStatus(tile, row, col, errorLookup).hasError ||
                    tile && getTileStatus(tile, row, col, errorLookup).hasWarning) {
                    next.add(key);
                }
                // If tile has no component or no issues, key is dropped (border clears)
            });
            // Avoid re-render if nothing changed
            if (next.size === prev.size) return prev;
            return next;
        });
    }, [gridHook.grid, errorLookup, blockedTileKeys.size]);

    const hasBlockedAttempt = blockedTileKeys.size > 0;

    const isSelectedTileFlickering = useMemo(() => {
        if (!selectedTile) return false;
        return getControlFlickerTiles(gridHook.grid, gridHook.lastControlChange)
            .some(({row, col}) => row === selectedTile.row && col === selectedTile.col);
    }, [gridHook.grid, gridHook.lastControlChange, selectedTile]);

    // ── Mode toggle ───────────────────────────────────────────────────────────

    const resetGridVacuumToAir = useCallback(() => {
        gridHook.setGrid(prev =>
            prev.map(row =>
                row.map(tile => ({
                    ...tile,
                    connections: {...tile.connections},
                    state: {
                        ...tile.state,
                        vacuum: VACUUM_STATES.AIR,
                        control: tile.component?.activeElement
                            ? (tile.component.id === 'valve' || tile.component.id === 'venting-valve'
                                ? 'closed'
                                : 'off')
                            : tile.state.control,
                    }
                }))
            )
        );
    }, [gridHook]);

    const handleToggleMode = useCallback(() => {
        if (appMode === 'editor') {
            if (!canRunSimulation) {
                // Snapshot exactly which tiles are faulty right now
                const faultyKeys = new Set<string>();
                gridHook.grid.forEach((row, rowIndex) => {
                    row.forEach((tile, colIndex) => {
                        const status = getTileStatus(tile, rowIndex, colIndex, errorLookup);
                        if (status.hasError || status.hasWarning) {
                            faultyKeys.add(`${rowIndex},${colIndex}`);
                        }
                    });
                });
                setBlockedTileKeys(faultyKeys);
                return;
            }
            // Clean run — clear all blocked borders and start
            setBlockedTileKeys(new Set());
            setAppMode('simulation');
        } else {
            resetGridVacuumToAir();
            setAppMode('editor');
            // blockedTileKeys intentionally NOT cleared — any still-broken
            // components keep their red border after stopping simulation.
        }
    }, [appMode, canRunSimulation, gridHook.grid, errorLookup, resetGridVacuumToAir]);

    // Escape key exits simulation mode
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && appMode === 'simulation') {
                resetGridVacuumToAir();
                setAppMode('editor');
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [appMode, resetGridVacuumToAir]);

    const {handleMouseDown, handleMouseMove, handleMouseUp, handleRightClick, handleControlClick} =
        useGridInteractions({gridHook, selectedComponent, setSelectedTile, appMode});

    const {handleCreateNewFile, handleSave, handleSaveAs, handleOpen} =
        useTileGridFileController({
            fileOps,
            gridHook,
            setShowSaveAsDialog,
            setShowOpenFileDialog,
            setSelectedComponent,
        });

    // ── Container resize tracking ─────────────────────────────────────────────

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(entries => {
            const entry = entries[0];
            if (entry) setContainerDim({width: entry.contentRect.width, height: entry.contentRect.height});
        });
        observer.observe(el);
        setContainerDim({width: el.clientWidth, height: el.clientHeight});
        return () => observer.disconnect();
    }, []);

    useLayoutEffect(() => {
        const onResize = () => setWindowWidth(window.innerWidth);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // ── Grid dimension actions ────────────────────────────────────────────────

    const handleAddColumn = useCallback((direction: 'left' | 'right') => {
        const success = direction === 'left' ? gridHook.addColumnLeft() : gridHook.addColumnRight();
        if (!success) alert(`Cannot add: Grid maximum is ${DIMENSION_LIMITS.X_MAX} columns`);
    }, [gridHook]);

    const handleAddRow = useCallback((direction: 'top' | 'bottom') => {
        const success = direction === 'top' ? gridHook.addRowTop() : gridHook.addRowBottom();
        if (!success) alert(`Cannot add: Grid maximum is ${DIMENSION_LIMITS.Y_MAX} rows`);
    }, [gridHook]);

    const handleRemoveColumn = useCallback((direction: 'left' | 'right') => {
        const success = direction === 'left' ? gridHook.removeColumnLeft() : gridHook.removeColumnRight();
        if (!success) alert(`Cannot remove: Grid minimum is ${DIMENSION_LIMITS.X_MIN} columns`);
    }, [gridHook]);

    const handleRemoveRow = useCallback((direction: 'top' | 'bottom') => {
        const success = direction === 'top' ? gridHook.removeRowTop() : gridHook.removeRowBottom();
        if (!success) alert(`Cannot remove: Grid minimum is ${DIMENSION_LIMITS.Y_MIN} rows`);
    }, [gridHook]);

    // ── Panel layout helpers ──────────────────────────────────────────────────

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
                    [panelId]: {...current.panels[panelId], side: targetSide, minimized: false, order: targetOrder},
                },
                activeTabBySide: {...current.activeTabBySide, [targetSide]: panelId},
            };
        });
    }, []);

    const handlePanelIconClick = useCallback((panelId: PanelId) => {
        setPanelLayout(current => {
            const panel = current.panels[panelId];
            const side = panel.side;
            const isCurrentlyShown = current.activeTabBySide[side] === panelId && !panel.minimized;
            if (isCurrentlyShown) {
                return {
                    ...current,
                    panels: {...current.panels, [panelId]: {...panel, minimized: true}},
                    activeTabBySide: {...current.activeTabBySide, [side]: null as unknown as PanelId},
                };
            }
            return {
                ...current,
                panels: {...current.panels, [panelId]: {...panel, minimized: false}},
                activeTabBySide: {...current.activeTabBySide, [side]: panelId},
            };
        });
    }, []);

    // ── Drag & drop ───────────────────────────────────────────────────────────

    const {dragState, dropPreviewSide, startDrag} = usePanelDragDrop({
        mainContentRef,
        movePanelToSide,
    });

    // ── Panel rendering ───────────────────────────────────────────────────────

    const selectedTileData = selectedTile ?
        gridHook.grid[selectedTile.row]?.[selectedTile.col] : null;

    const renderPanel = useCallback((panelId: PanelId) => {
        if (panelId === 'componentPalette') {
            return (
                <ComponentPalette
                    className="h-full"
                    components={COMPONENTS}
                    selectedComponent={appMode === 'simulation' ? undefined : selectedComponent}
                    onSelectComponent={appMode === 'simulation' ? () => {} : setSelectedComponent}
                    onClearGrid={appMode === 'simulation' ? () => {} : gridHook.clearGrid}
                    disabled={appMode === 'simulation'}
                />
            );
        }
        return (
            <InfoPanel
                className="h-full"
                selectedTile={selectedTile}
                tile={selectedTileData}
                grid={gridHook.grid}
                validationErrors={errorLookup}
                isControlFlickering={isSelectedTileFlickering}
                onControlClick={e => selectedTile && appMode === 'simulation' && handleControlClick(selectedTile.row, selectedTile.col, e)}
                onSwapHvPumpInlet={() => selectedTile && gridHook.swapHvPumpInlet(selectedTile.row, selectedTile.col)}
                appMode={appMode}
            />
        );
    }, [errorLookup, gridHook.clearGrid, handleControlClick, isSelectedTileFlickering, selectedComponent, selectedTile, selectedTileData, appMode]);

    const renderSide = useCallback((side: PanelSide) => {
        const panelIds = panelIdsBySide[side];
        if (panelIds.length === 0) return null;

        const activePanelId = (() => {
            const preferred = panelLayout.activeTabBySide[side] as PanelId | null;
            if (!preferred) return null;
            const panel = panelLayout.panels[preferred];
            if (panel && panel.side === side && !panel.minimized) return preferred;
            return null;
        })();

        const isRight = side === 'right';
        const isDropTarget = dragState !== null && dropPreviewSide === side;
        const contentWidth = activePanelId ? getPanelWidth(activePanelId, windowWidth) : 0;

        const rail = (
            <div
                className={`flex-none flex flex-col items-center gap-1 py-2 px-1 bg-white border-gray-200 ${isRight ? 'border-l' : 'border-r'} transition-colors ${isDropTarget ? 'bg-blue-50' : ''}`}
                style={{width: RAIL_WIDTH}}
            >
                {panelIds.map(panelId => {
                    const visible = !panelLayout.panels[panelId].minimized && panelId === activePanelId;
                    return (
                        <button
                            key={panelId}
                            title={`${PANEL_TITLE[panelId]} — drag to move`}
                            onPointerDown={e => { e.preventDefault(); startDrag(panelId, e); }}
                            onClick={() => handlePanelIconClick(panelId)}
                            className={`relative w-8 h-8 rounded flex items-center justify-center text-base cursor-pointer select-none transition-all ${visible ? 'bg-blue-100 text-blue-700 shadow-sm' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'}`}
                        >
                            {PANEL_ICON[panelId]}
                            {visible && (
                                <span className={`absolute top-1.5 bottom-1.5 w-0.5 rounded-full bg-blue-500 ${isRight ? 'right-0' : 'left-0'}`} />
                            )}
                        </button>
                    );
                })}
                {isDropTarget && (
                    <div className="mt-auto mb-2 text-[9px] text-blue-500 text-center leading-tight px-1">Drop here</div>
                )}
            </div>
        );

        const content = activePanelId ? (
            <div className="flex-none flex flex-col min-h-0" style={{width: contentWidth}}>
                <div className={`flex-1 min-h-0 ${isRight ? 'pr-0 pl-2 py-2' : 'pl-0 pr-2 py-2'}`}>
                    {renderPanel(activePanelId)}
                </div>
            </div>
        ) : null;

        return (
            <div key={side} className={`flex-none flex min-h-0 ${isRight ? 'flex-row-reverse' : 'flex-row'}`}>
                {rail}
                {content}
            </div>
        );
    }, [
        panelIdsBySide, panelLayout, dragState, dropPreviewSide,
        startDrag, handlePanelIconClick, renderPanel, windowWidth,
    ]);

    // ─────────────────────────────────────────────────────────────────────────

    return (
        <div className="h-screen flex flex-col overflow-hidden bg-gray-100">
            <Header
                onNew={() => setShowNewFileDialog(true)}
                onOpen={() => setShowOpenFileDialog(true)}
                onSave={handleSave}
                onSaveAs={() => setShowSaveAsDialog(true)}
                onAddColumnLeft={() => handleAddColumn('left')}
                onAddColumnRight={() => handleAddColumn('right')}
                onAddRowTop={() => handleAddRow('top')}
                onAddRowBottom={() => handleAddRow('bottom')}
                onRemoveColumnLeft={() => handleRemoveColumn('left')}
                onRemoveColumnRight={() => handleRemoveColumn('right')}
                onRemoveRowTop={() => handleRemoveRow('top')}
                onRemoveRowBottom={() => handleRemoveRow('bottom')}
                appMode={appMode}
                onToggleMode={handleToggleMode}
                hasBlockedAttempt={hasBlockedAttempt}
            />

            <div ref={mainContentRef} className="flex-1 flex min-h-0 overflow-hidden bg-gray-100">
                {renderSide('left')}

                {/* Grid canvas */}
                <div className={`flex-1 flex flex-col min-w-0 bg-white rounded-lg shadow-lg p-4 my-2 transition-all ${dropPreviewSide ? 'ring-2 ring-blue-300 ring-offset-1' : ''} ${appMode === 'simulation' ? 'ring-2 ring-green-400/40' : ''}`}>
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-lg font-semibold text-gray-700">System Diagram</h2>
                        <div className="flex items-center gap-3">
                            {appMode === 'simulation' && (
                                <span className="text-xs text-green-600 font-medium flex items-center gap-1">
                                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                                    Simulation running
                                </span>
                            )}
                            {fileOps.currentFileName && (
                                <div className="text-xs text-gray-600">
                                    <span className="font-semibold">File:</span> {fileOps.currentFileName}.json
                                </div>
                            )}
                        </div>
                    </div>

                    <div
                        ref={containerRef}
                        className={`flex-1 rounded-lg overflow-hidden flex items-center justify-center transition-colors ${
                            appMode === 'simulation' ? 'bg-gray-900/5' : 'bg-gray-200'
                        }`}
                    >
                        <TileGrid
                            grid={gridHook.grid}
                            gridSize={gridHook.gridSize}
                            layout={layout}
                            errorLookup={errorLookup}
                            lastControlChange={gridHook.lastControlChange}
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onContextMenu={handleRightClick}
                            onControlClick={handleControlClick}
                            appMode={appMode}
                            blockedTileKeys={blockedTileKeys}
                        />
                    </div>
                </div>

                {renderSide('right')}
            </div>

            {/* Drag ghost overlay */}
            {dragState && (
                <div
                    className="fixed pointer-events-none z-50 bg-white border border-blue-400 rounded-lg px-3 py-2 text-gray-700 text-sm shadow-2xl flex items-center gap-2 opacity-95"
                    style={{left: dragState.x + 12, top: dragState.y - 16}}
                >
                    <span>{PANEL_ICON[dragState.panelId]}</span>
                    <span>{PANEL_TITLE[dragState.panelId]}</span>
                    <span className="text-[10px] text-blue-500 ml-1">→ {dropPreviewSide ?? '…'}</span>
                </div>
            )}

            {showNewFileDialog && (
                <NewFileDialog onClose={() => setShowNewFileDialog(false)} onCreate={handleCreateNewFile} />
            )}
            {showSaveAsDialog && (
                <SaveAsDialog
                    initialFileName={fileOps.currentFileName || 'untitled'}
                    onClose={() => setShowSaveAsDialog(false)}
                    onSaveAs={handleSaveAs}
                />
            )}
            {showOpenFileDialog && (
                <OpenFileDialog onClose={() => setShowOpenFileDialog(false)} onOpen={handleOpen} />
            )}
        </div>
    );
};

export default TileGridCanvas;