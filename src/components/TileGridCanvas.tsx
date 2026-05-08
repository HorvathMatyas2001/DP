import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import Header from './Header';
import NewFileDialog from './NewFileDialog';
import SaveAsDialog from './SaveAsDialog';
import OpenFileDialog from './OpenFileDialog';
import ConfirmDialog from './ConfirmDialog';
import SchemeTabs from './SchemeTabs';
import ComponentPalette from './panels/ComponentPalette';
import InfoPanel from './panels/InfoPanel';
import TileGrid from './grid/TileGrid';
import {useGrid} from '../hooks/useGrid';
import {useSchemes} from '../hooks/useSchemes';
import {useTileLayout} from '../hooks/useTileLayout';
import {useGridInteractions} from '../hooks/useGridInteractions';
import {usePanelDragDrop} from '../hooks/usePanelDragDrop';
import {usePanelLayout} from '../hooks/usePanelLayout';
import {AppMode, Component, PanelId, PanelSide, TilePosition} from '../types';
import {COMPONENTS, DIMENSION_LIMITS} from '../utils/constants';
import {getPanelWidth, PANEL_TITLE, PANEL_ICON, RAIL_WIDTH} from '../utils/panelConfig';
import {createValidationErrorMap, hasGridBlockers, getTileStatus} from '../utils/validationHelpers';
import {createPositionKey} from '../utils/graphTraversal';
import {getControlFlickerTiles, validateGrid, recalculateSimulationState} from '../services/simulationService';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';
import {getDefaultControlState} from '../utils/componentMetadata';
import {getConnectedNeighborDirections} from '../utils/connectionHelpers';
import {isHvPump, isValve, isVentingValve} from '../utils/componentMetadata';
import {loadGridFromFile, saveGridToFile} from '../services/fileService';

// ─── Dialog state ─────────────────────────────────────────────────────────────

type DialogType = 'new' | 'saveAs' | 'open' | null;

// ─── Component ────────────────────────────────────────────────────────────────

const TileGridCanvas = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mainContentRef = useRef<HTMLDivElement>(null);
    const [containerDim, setContainerDim] = useState({width: 0, height: 0});
    const [windowWidth, setWindowWidth] = useState(window.innerWidth);
    const [activeDialog, setActiveDialog] = useState<DialogType>(null);
    // Tab id waiting for the "unsaved changes" confirm — null means no dialog showing
    const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
    const [selectedComponent, setSelectedComponent] = useState<Component | null | undefined>(undefined);
    const [selectedTile, setSelectedTile] = useState<TilePosition | null>(null);
    const [appMode, setAppMode] = useState<AppMode>('editor');

    /**
     * Tile keys ("row,col") that had errors/warnings when play was blocked.
     * Pruned automatically as tiles are fixed; cleared on successful simulation start.
     */
    const [blockedTileKeys, setBlockedTileKeys] = useState<Set<string>>(new Set());

    // ── Multi-tab scheme management ───────────────────────────────────────────

    const schemes = useSchemes();

    // Always-current mirror of schemes.tabs — lets handleCloseTab read live
    // isDirty without being affected by stale useCallback closures.
    const tabsRef = useRef(schemes.tabs);
    useEffect(() => { tabsRef.current = schemes.tabs; }, [schemes.tabs]);

    // Single shared gridHook – its state is driven by the active tab
    const gridHook = useGrid(0, 0);

    // Guard: when we're loading a tab's grid INTO gridHook we should not
    // immediately echo it back into the tab (which would mark it dirty).
    //
    // We use a counter instead of a boolean so that BOTH the grid effect AND
    // the gridSize effect are each suppressed once during a tab-load. Without
    // this, the gridSize echo-back would fire before it gets a chance to be
    // suppressed, marking the fresh tab dirty immediately.
    const loadingEchoCountRef = useRef(0);
    const prevTabIdRef = useRef<string | null>(null);

    // When the active tab changes, sync the gridHook to that tab's data
    useEffect(() => {
        if (prevTabIdRef.current === schemes.activeTabId) return;
        prevTabIdRef.current = schemes.activeTabId;

        if (!schemes.activeTab) {
            gridHook.resetGrid(0, 0);
            return;
        }
        // Load the tab's grid into the hook (suppress both echo-backs)
        loadingEchoCountRef.current = 2; // one for grid, one for gridSize
        gridHook.setGrid(schemes.activeTab.grid);
        gridHook.setGridSize(schemes.activeTab.gridSize);
        // Reset interaction state
        setSelectedTile(null);
        setBlockedTileKeys(new Set());
        if (appMode === 'simulation') {
            setAppMode('editor');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [schemes.activeTabId]);

    // Whenever gridHook.grid changes (user edits), push it back into the active tab
    useEffect(() => {
        if (!schemes.activeTabId) return;
        if (loadingEchoCountRef.current > 0) {
            loadingEchoCountRef.current--;
            return;
        }
        schemes.setActiveGrid(gridHook.grid);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gridHook.grid]);

    // Whenever gridHook.gridSize changes (add/remove row/col), push it into the active tab
    useEffect(() => {
        if (!schemes.activeTabId) return;
        if (loadingEchoCountRef.current > 0) {
            loadingEchoCountRef.current--;
            return;
        }
        schemes.setActiveGridSize(gridHook.gridSize);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gridHook.gridSize]);

    // ── Derived scheme state ──────────────────────────────────────────────────

    const hasActiveScheme = gridHook.gridSize.rows > 0 && gridHook.gridSize.cols > 0;
    const currentFileName = schemes.activeTab?.name ?? '';
    const currentFilePath = schemes.activeTab?.filePath ?? '';

    // ── Validation & layout ───────────────────────────────────────────────────

    const gridErrors = useMemo(() => validateGrid(gridHook.grid), [gridHook.grid]);
    const errorLookup = useMemo(() => createValidationErrorMap(gridErrors), [gridErrors]);
    const layout = useTileLayout(containerDim, gridHook.gridSize);

    const canRunSimulation = useMemo(
        () => hasActiveScheme && !hasGridBlockers(gridHook.grid, errorLookup),
        [hasActiveScheme, gridHook.grid, errorLookup]
    );

    // Prune blockedTileKeys when tiles are fixed
    useEffect(() => {
        if (blockedTileKeys.size === 0) return;
        setBlockedTileKeys(prev => {
            const next = new Set<string>();
            prev.forEach(key => {
                const [row, col] = key.split(',').map(Number);
                const tile = gridHook.grid[row]?.[col];
                if (!tile) return;
                const status = getTileStatus(tile, row, col, errorLookup);
                if (status.hasError || status.hasWarning) {
                    next.add(key);
                }
            });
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

    // ── Auto-focus Info panel when a tile is inspected ────────────────────────

    const {panelLayout, panelIdsBySide, movePanelToSide, togglePanel, focusPanel, getActivePanelId} = usePanelLayout();

    useEffect(() => {
        if (!selectedTile) return;
        focusPanel('infoPanel');
    }, [selectedTile]);

    // ── Mode toggle ───────────────────────────────────────────────────────────

    const resetGridVacuumToAir = useCallback(() => {
        gridHook.setGrid(prev =>
            recalculateSimulationState(
                prev.map(row =>
                    row.map(tile => ({
                        ...tile,
                        connections: {...tile.connections},
                        state: {
                            ...tile.state,
                            vacuum: VACUUM_STATES.AIR,
                            vacuumSides: undefined,
                            control: tile.component?.activeElement
                                ? getDefaultControlState(tile.component)
                                : tile.state.control,
                        }
                    }))
                )
            )
        );
    }, [gridHook]);

    const handleToggleMode = useCallback(() => {
        if (!hasActiveScheme) return;
        if (appMode === 'editor') {
            if (!canRunSimulation) {
                const faultyKeys = new Set<string>();
                gridHook.grid.forEach((row, rowIndex) => {
                    row.forEach((tile, colIndex) => {
                        const status = getTileStatus(tile, rowIndex, colIndex, errorLookup);
                        if (status.hasError || status.hasWarning) {
                            faultyKeys.add(createPositionKey(rowIndex, colIndex));
                        }
                    });
                });
                setBlockedTileKeys(faultyKeys);
                return;
            }
            setBlockedTileKeys(new Set());
            setAppMode('simulation');
        } else {
            resetGridVacuumToAir();
            setAppMode('editor');
        }
    }, [appMode, hasActiveScheme, canRunSimulation, gridHook.grid, errorLookup, resetGridVacuumToAir]);

    // Escape key exits simulation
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

    // ── File operations ───────────────────────────────────────────────────────

    const handleCreateNewFile = useCallback((fileName: string, width: number, height: number, fullPath: string) => {
        schemes.openNewScheme(fileName, fullPath, height, width);
        setSelectedComponent(undefined);
        setActiveDialog(null);
    }, [schemes]);

    const handleSave = useCallback(async () => {
        if (!schemes.activeTab) return;
        if (!currentFilePath) {
            setActiveDialog('saveAs');
            return;
        }
        try {
            await saveGridToFile(gridHook.grid, currentFilePath);
            schemes.markSaved();
            alert('Board saved successfully!');
        } catch (err) {
            alert('Failed to save: ' + err);
        }
    }, [schemes, currentFilePath, gridHook.grid]);

    const handleSaveAs = useCallback(async (filePath: string) => {
        try {
            await saveGridToFile(gridHook.grid, filePath);
            const parts = filePath.split(/[\\/]/);
            const name = parts[parts.length - 1].replace('.json', '');
            schemes.markSaved(name, filePath);
            setActiveDialog(null);
            alert('Board saved successfully!');
        } catch (err) {
            alert('Failed to save: ' + err);
        }
    }, [schemes, gridHook.grid]);

    const handleOpen = useCallback(async (filePath: string) => {
        try {
            const result = await loadGridFromFile(filePath);
            const parts = filePath.split(/[\\/]/);
            const name = parts[parts.length - 1].replace('.json', '');
            schemes.openLoadedScheme(name, filePath, result.grid, result.height, result.width);
            setActiveDialog(null);
        } catch (err) {
            console.error('Failed to load file:', err);
            alert('Could not load the file. Check the console for details.');
        }
    }, [schemes]);

    // ── Close tab ─────────────────────────────────────────────────────────────

    // If the tab is dirty we show a React modal (window.confirm is blocked by
    // Tauri and returns false immediately). The modal sets pendingCloseTabId;
    // confirming it calls schemes.closeTab and clears the pending id.
    const handleCloseTab = useCallback((tabId: string) => {
        const tab = tabsRef.current.find(t => t.id === tabId);
        if (!tab) return;
        if (tab.isDirty) {
            setPendingCloseTabId(tabId);  // open the confirm dialog, do NOT close yet
            return;
        }
        schemes.closeTab(tabId);
    }, [schemes]);

    const handleConfirmClose = useCallback(() => {
        if (pendingCloseTabId) {
            schemes.closeTab(pendingCloseTabId);
        }
        setPendingCloseTabId(null);
    }, [pendingCloseTabId, schemes]);

    const handleCancelClose = useCallback(() => {
        setPendingCloseTabId(null);
    }, []);

    // ── Interactions ──────────────────────────────────────────────────────────

    const {handleMouseDown, handleMouseMove, handleMouseUp, handleRightClick, handleControlClick} =
        useGridInteractions({gridHook, selectedComponent, setSelectedTile, appMode});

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

    // ── Drag & drop ───────────────────────────────────────────────────────────

    const {dragState, dropPreviewSide, startDrag} = usePanelDragDrop({
        mainContentRef,
        movePanelToSide,
    });

    // ── Panel rendering ───────────────────────────────────────────────────────

    const selectedTileData = selectedTile ? gridHook.grid[selectedTile.row]?.[selectedTile.col] : null;

    // ── Debug helpers exposed in browser console ──────────────────────────────
    useEffect(() => {
        const toDebugSnapshot = (tile: typeof gridHook.grid[number][number], row: number, col: number) => {
            const componentId = tile.component?.id ?? null;
            const isDualPort = componentId
                ? (isHvPump(componentId) || (isValve(componentId) && !isVentingValve(componentId)))
                : false;

            return {
                row,
                col,
                componentId,
                control: tile.state.control,
                vacuum: isDualPort ? null : tile.state.vacuum,
                vacuumSides: tile.state.vacuumSides ? {...tile.state.vacuumSides} : undefined,
                connections: {...tile.connections},
                connectedNeighborDirections: getConnectedNeighborDirections(gridHook.grid, row, col),
            };
        };

        (window as any).dpDebug = {
            getTile: (row: number, col: number) => {
                const tile = gridHook.grid[row]?.[col];
                if (!tile) return null;
                return toDebugSnapshot(tile, row, col);
            },
            dumpGrid: () =>
                gridHook.grid.map((row, rowIndex) =>
                    row.map((tile, colIndex) => toDebugSnapshot(tile, rowIndex, colIndex)),
                ),
        };

        return () => {
            delete (window as any).dpDebug;
        };
    }, [gridHook.grid]);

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
    }, [errorLookup, gridHook, handleControlClick, isSelectedTileFlickering, selectedComponent, selectedTile, selectedTileData, appMode]);

    const renderSide = useCallback((side: PanelSide) => {
        const panelIds = panelIdsBySide[side];
        if (panelIds.length === 0) return null;

        const activePanelId = getActivePanelId(side);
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
                            onClick={() => togglePanel(panelId)}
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
        panelIdsBySide, panelLayout, getActivePanelId, dragState, dropPreviewSide,
        startDrag, togglePanel, renderPanel, windowWidth,
    ]);

    // ─── Render ───────────────────────────────────────────────────────────────

    return (
        <div className="h-screen flex flex-col overflow-hidden bg-gray-100">
            <Header
                onNew={() => setActiveDialog('new')}
                onOpen={() => setActiveDialog('open')}
                onSave={handleSave}
                onSaveAs={() => setActiveDialog('saveAs')}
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
                gridSize={gridHook.gridSize}
                hasActiveScheme={hasActiveScheme}
            />

            <div ref={mainContentRef} className="flex-1 flex min-h-0 overflow-hidden bg-gray-100">
                {renderSide('left')}

                {/* ── Outer white card ── */}
                <div className={`flex-1 min-w-0 min-h-0 mx-3 my-3 flex flex-col overflow-hidden rounded-xl bg-white shadow-xl transition-all ${dropPreviewSide ? 'ring-2 ring-blue-400 ring-offset-2' : ''} ${appMode === 'simulation' ? 'ring-2 ring-green-400/40' : ''}`}>

                    {/* ── Tab bar ── */}
                    <SchemeTabs
                        tabs={schemes.tabs}
                        activeTabId={schemes.activeTabId}
                        onSelectTab={id => {
                            if (id === schemes.activeTabId) return;
                            schemes.setActiveGrid(gridHook.grid);
                            schemes.setActiveGridSize(gridHook.gridSize);
                            schemes.setActiveTabId(id);
                        }}
                        onCloseTab={handleCloseTab}
                        onNewScheme={() => setActiveDialog('new')}
                        appMode={appMode}
                    />

                    {/* ── Inner area — fills remaining space with padding so grid/dashed box float inside ── */}
                    <div className="flex-1 min-h-0 p-3 flex flex-col">
                        <div
                            ref={containerRef}
                            className={`flex-1 overflow-hidden flex items-center justify-center transition-colors rounded-lg ${
                                hasActiveScheme
                                    ? (appMode === 'simulation' ? 'bg-gray-900/5' : 'bg-gray-200')
                                    : 'bg-gray-50 border-2 border-dashed border-gray-200 flex-col'
                            }`}
                        >
                            {hasActiveScheme ? (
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
                            ) : (
                                <>
                                    <div className="text-gray-400 text-6xl mb-4">📐</div>
                                    <h2 className="text-xl font-semibold text-gray-500 mb-2">No scheme open</h2>
                                    <p className="text-sm text-gray-400 mb-6">Create a new scheme or open an existing one to get started.</p>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setActiveDialog('new')}
                                            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium text-sm flex items-center gap-2"
                                        >
                                            ✨ New Scheme
                                        </button>
                                        <button
                                            onClick={() => setActiveDialog('open')}
                                            className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium text-sm flex items-center gap-2"
                                        >
                                            📁 Open File
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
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
                    <span className="text-[10px] text-blue-500 ml-1">→ {dropPreviewSide ? dropPreviewSide : '…'}</span>
                </div>
            )}

            {/* Dialogs */}
            {activeDialog === 'new' && (
                <NewFileDialog onClose={() => setActiveDialog(null)} onCreate={handleCreateNewFile} />
            )}
            {activeDialog === 'saveAs' && (
                <SaveAsDialog
                    initialFileName={currentFileName || 'untitled'}
                    onClose={() => setActiveDialog(null)}
                    onSaveAs={handleSaveAs}
                />
            )}
            {activeDialog === 'open' && (
                <OpenFileDialog onClose={() => setActiveDialog(null)} onOpen={handleOpen} />
            )}
            {pendingCloseTabId && (() => {
                const tab = tabsRef.current.find(t => t.id === pendingCloseTabId);
                return (
                    <ConfirmDialog
                        title="Unsaved changes"
                        message={`"${tab?.name || 'Untitled'}" has unsaved changes. Close anyway?`}
                        confirmLabel="Close anyway"
                        cancelLabel="Cancel"
                        onConfirm={handleConfirmClose}
                        onCancel={handleCancelClose}
                    />
                );
            })()}
        </div>
    );
};

export default TileGridCanvas;