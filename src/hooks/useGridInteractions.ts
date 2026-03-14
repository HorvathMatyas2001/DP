import { MouseEvent, useCallback } from 'react';
import { Component, TilePosition } from '../types';
import { useGrid } from './useGrid';

type UseGridInteractionsParams = {
    gridHook: ReturnType<typeof useGrid>;
    selectedComponent: Component | null | undefined;
    setSelectedTile: (tile: TilePosition | null) => void;
};

export const useGridInteractions = ({
                                        gridHook,
                                        selectedComponent,
                                        setSelectedTile
                                    }: UseGridInteractionsParams) => {
    const handleMouseDown = useCallback((row: number, col: number) => {
        gridHook.setDragStart({ row, col });
        gridHook.setIsDragging(false);
    }, [gridHook]);

    const handleMouseMove = useCallback((row: number, col: number) => {
        if (gridHook.dragStart && (gridHook.dragStart.row !== row || gridHook.dragStart.col !== col)) {
            gridHook.setIsDragging(true);
        }
    }, [gridHook]);

    const handleMouseUp = useCallback((row: number, col: number) => {
        if (!gridHook.dragStart) return;

        if (gridHook.isDragging && (gridHook.dragStart.row !== row || gridHook.dragStart.col !== col)) {
            gridHook.toggleConnection(gridHook.dragStart.row, gridHook.dragStart.col, row, col);
        } else if (!gridHook.isDragging && selectedComponent !== undefined) {
            gridHook.placeComponent(row, col, selectedComponent);
        }

        gridHook.setDragStart(null);
        gridHook.setIsDragging(false);
    }, [gridHook, selectedComponent]);

    const handleRightClick = useCallback((row: number, col: number, e: MouseEvent) => {
        e.preventDefault();
        setSelectedTile({ row, col });
    }, [setSelectedTile]);

    const handleControlClick = useCallback((row: number, col: number, e: MouseEvent) => {
        e.stopPropagation();
        gridHook.toggleControl(row, col);
    }, [gridHook]);

    return {
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        handleRightClick,
        handleControlClick
    };
};