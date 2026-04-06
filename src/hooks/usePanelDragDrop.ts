import React, {useCallback, useRef, useState} from 'react';
import {PanelId, PanelLayoutState, PanelSide} from '../types';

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

// ─── Panel layout state helpers ───────────────────────────────────────────────

export const DEFAULT_PANEL_LAYOUT: PanelLayoutState = {
    panels: {
        componentPalette: {side: 'left', minimized: false, order: 0},
        infoPanel: {side: 'right', minimized: false, order: 0},
    },
    activeTabBySide: {left: 'componentPalette', right: 'infoPanel'},
};

export const PANEL_WIDTH_FULL: Record<PanelId, number> = {
    componentPalette: 220,
    infoPanel: 280,
};

export const PANEL_WIDTH_SM: Record<PanelId, number> = {
    componentPalette: 140,
    infoPanel: 160,
};

export const PANEL_WIDTH_MD: Record<PanelId, number> = {
    componentPalette: 180,
    infoPanel: 220,
};

export const getPanelWidth = (panelId: PanelId, windowWidth: number): number => {
    if (windowWidth < 768) return PANEL_WIDTH_SM[panelId];
    if (windowWidth < 1200) return PANEL_WIDTH_MD[panelId];
    return PANEL_WIDTH_FULL[panelId];
};

export const PANEL_TITLE: Record<PanelId, string> = {
    componentPalette: 'Tools',
    infoPanel: 'Info',
};

export const PANEL_ICON: Record<PanelId, string> = {
    componentPalette: '🧰',
    infoPanel: 'ℹ️',
};

export const RAIL_WIDTH = 40;