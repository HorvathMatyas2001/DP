export type PanelSide = 'left' | 'right';

export type PanelId = 'componentPalette' | 'infoPanel';

export interface PanelLayoutItem {
    side: PanelSide;
    minimized: boolean;
    order: number;
}

export type ActiveTabBySide = Record<PanelSide, PanelId | null>;

export interface PanelLayoutState {
    panels: Record<PanelId, PanelLayoutItem>;
    activeTabBySide: ActiveTabBySide;
}