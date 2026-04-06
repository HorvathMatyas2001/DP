import {PanelId, PanelLayoutState} from '../types';

// ─── Panel widths by breakpoint ───────────────────────────────────────────────

const PANEL_WIDTH_SM: Record<PanelId, number> = {
    componentPalette: 140,
    infoPanel: 160,
};

const PANEL_WIDTH_MD: Record<PanelId, number> = {
    componentPalette: 180,
    infoPanel: 220,
};

const PANEL_WIDTH_FULL: Record<PanelId, number> = {
    componentPalette: 220,
    infoPanel: 280,
};

export const getPanelWidth = (panelId: PanelId, windowWidth: number): number => {
    if (windowWidth < 768) return PANEL_WIDTH_SM[panelId];
    if (windowWidth < 1200) return PANEL_WIDTH_MD[panelId];
    return PANEL_WIDTH_FULL[panelId];
};

// ─── Panel display metadata ───────────────────────────────────────────────────

export const PANEL_TITLE: Record<PanelId, string> = {
    componentPalette: 'Tools',
    infoPanel: 'Info',
};

export const PANEL_ICON: Record<PanelId, string> = {
    componentPalette: '🧰',
    infoPanel: 'ℹ️',
};

export const RAIL_WIDTH = 40;

// ─── Default layout ───────────────────────────────────────────────────────────

export const DEFAULT_PANEL_LAYOUT: PanelLayoutState = {
    panels: {
        componentPalette: {side: 'left', minimized: false, order: 0},
        infoPanel: {side: 'right', minimized: false, order: 0},
    },
    activeTabBySide: {left: 'componentPalette', right: 'infoPanel'},
};