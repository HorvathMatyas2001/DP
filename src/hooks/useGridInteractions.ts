import {MouseEvent, useCallback} from 'react';
import {Component, TilePosition} from '../types';
import {useGrid} from './useGrid';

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
        setDragStart({ row, col });
        setIsDragging(false);
    }, [setDragStart, setIsDragging]);

    const handleMouseMove = useCallback((row: number, col: number) => {
        if (dragStart && (dragStart.row !== row || dragStart.col !== col)) {
            setIsDragging(true);
        }
    }, [dragStart, setIsDragging]);

    const handleMouseUp = useCallback((row: number, col: number, e: MouseEvent) => {
        if (e.button !== 0) return;
        if (!dragStart) return;

        if (isDragging && (dragStart.row !== row || dragStart.col !== col)) {
            toggleConnection(dragStart.row, dragStart.col, row, col);
        } else if (!isDragging && selectedComponent !== undefined) {
            placeComponent(row, col, selectedComponent);
        }

        setDragStart(null);
        setIsDragging(false);
    }, [dragStart, isDragging, toggleConnection, placeComponent, selectedComponent, setDragStart, setIsDragging]);

    const handleRightClick = useCallback((row: number, col: number, e: MouseEvent) => {
        e.preventDefault();
        setSelectedTile({row, col});
    }, [setSelectedTile]);

    const handleControlClick = useCallback((row: number, col: number, e: MouseEvent) => {
        e.stopPropagation();
        toggleControl(row, col);
    }, [toggleControl]);

    return {
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
        handleRightClick,
        handleControlClick
    };
};