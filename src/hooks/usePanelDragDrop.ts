import React, {useCallback, useRef, useState} from 'react';
import {PanelId, PanelSide} from '../types';

export interface DragState {
    panelId: PanelId;
    x: number;
    y: number;
}

interface UsePanelDragDropParams {
    mainContentRef: React.RefObject<HTMLDivElement | null>;
    movePanelToSide: (panelId: PanelId, side: PanelSide) => void;
}

interface UsePanelDragDropResult {
    dragState: DragState | null;
    dropPreviewSide: PanelSide | null;
    startDrag: (panelId: PanelId, e: React.PointerEvent) => void;
}

export const usePanelDragDrop = ({
                                     mainContentRef,
                                     movePanelToSide,
                                 }: UsePanelDragDropParams): UsePanelDragDropResult => {
    const [dragState, setDragState] = useState<DragState | null>(null);
    const [dropPreviewSide, setDropPreviewSide] = useState<PanelSide | null>(null);
    const dragStateRef = useRef<DragState | null>(null);

    const getSideFromClientX = useCallback((clientX: number): PanelSide => {
        if (!mainContentRef.current) return 'left';
        const bounds = mainContentRef.current.getBoundingClientRect();
        return clientX < bounds.left + bounds.width / 2 ? 'left' : 'right';
    }, [mainContentRef]);

    const startDrag = useCallback((panelId: PanelId, e: React.PointerEvent) => {
        const startX = e.clientX;
        const startY = e.clientY;
        let moved = false;

        dragStateRef.current = null;

        const onMove = (ev: PointerEvent) => {
            const dx = Math.abs(ev.clientX - startX);
            const dy = Math.abs(ev.clientY - startY);

            if (!moved && (dx > 6 || dy > 6)) {
                moved = true;
            }

            if (moved) {
                const state = {panelId, x: ev.clientX, y: ev.clientY};
                dragStateRef.current = state;
                setDragState(state);
                setDropPreviewSide(getSideFromClientX(ev.clientX));
            }
        };

        const onUp = (ev: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);

            if (moved) {
                movePanelToSide(panelId, getSideFromClientX(ev.clientX));
            }

            dragStateRef.current = null;
            setDragState(null);
            setDropPreviewSide(null);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [getSideFromClientX, movePanelToSide]);

    return {dragState, dropPreviewSide, startDrag};
};