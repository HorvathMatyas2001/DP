import {MouseEvent, useCallback} from 'react';
import {Component, TilePosition} from '../types';
import {AppMode} from '../types/appMode.ts';
import {useGrid} from './useGrid';

type UseGridInteractionsParams = {
    gridHook: ReturnType<typeof useGrid>;
    selectedComponent: Component | null | undefined;
    setSelectedTile: (tile: TilePosition | null) => void;
    appMode: AppMode;
};

export const useGridInteractions = ({
                                        gridHook,
                                        selectedComponent,
                                        setSelectedTile,
                                        appMode,
                                    }: UseGridInteractionsParams) => {
    const {
        dragStart,
        isDragging,
        setDragStart,
        setIsDragging,
        toggleConnection,
        placeComponent,
        toggleControl
    } = gridHook;

    const handleMouseDown = useCallback((row: number, col: number, e: MouseEvent) => {
        if (e.button !== 0) return;
        // In simulation mode, don't start drags for connections/placement
        if (appMode === 'simulation') return;
        setDragStart({ row, col });
        setIsDragging(false);
    }, [setDragStart, setIsDragging, appMode]);

    const handleMouseMove = useCallback((row: number, col: number) => {
        if (appMode === 'simulation') return;
        if (dragStart && (dragStart.row !== row || dragStart.col !== col)) {
            setIsDragging(true);
        }
    }, [dragStart, setIsDragging, appMode]);

    const handleMouseUp = useCallback((row: number, col: number, e: MouseEvent) => {
        if (e.button !== 0) return;
        if (appMode === 'simulation') return;
        if (!dragStart) return;

        if (isDragging && (dragStart.row !== row || dragStart.col !== col)) {
            toggleConnection(dragStart.row, dragStart.col, row, col);
        } else if (!isDragging && selectedComponent !== undefined) {
            placeComponent(row, col, selectedComponent);
        }

        setDragStart(null);
        setIsDragging(false);
    }, [dragStart, isDragging, toggleConnection, placeComponent, selectedComponent, setDragStart, setIsDragging, appMode]);

    const handleRightClick = useCallback((row: number, col: number, e: MouseEvent) => {
        e.preventDefault();
        setSelectedTile({row, col});
    }, [setSelectedTile]);

    const handleControlClick = useCallback((row: number, col: number, e: MouseEvent) => {
        // Only allow control interactions in simulation mode
        if (appMode !== 'simulation') return;
        e.stopPropagation();
        toggleControl(row, col);
    }, [toggleControl, appMode]);

    return {
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        handleRightClick,
        handleControlClick
    };
};