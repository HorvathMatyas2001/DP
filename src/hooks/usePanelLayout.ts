import {useCallback, useMemo, useState} from 'react';
import {PanelId, PanelLayoutState, PanelSide} from '../types';
import {DEFAULT_PANEL_LAYOUT} from '../utils/panelConfig';

export const usePanelLayout = () => {
    const [panelLayout, setPanelLayout] = useState<PanelLayoutState>(DEFAULT_PANEL_LAYOUT);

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

    const togglePanel = useCallback((panelId: PanelId) => {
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

    /**
     * Brings a panel into view: un-minimizes it and makes it the active tab
     * on its side. No-op if it is already the active visible panel.
     */
    const focusPanel = useCallback((panelId: PanelId) => {
        setPanelLayout(current => {
            const panel = current.panels[panelId];
            const side = panel.side;
            const alreadyActive = current.activeTabBySide[side] === panelId && !panel.minimized;
            if (alreadyActive) return current;
            return {
                ...current,
                panels: {...current.panels, [panelId]: {...panel, minimized: false}},
                activeTabBySide: {...current.activeTabBySide, [side]: panelId},
            };
        });
    }, []);

    const getActivePanelId = useCallback((side: PanelSide): PanelId | null => {
        const preferred = panelLayout.activeTabBySide[side] as PanelId | null;
        if (!preferred) return null;
        const panel = panelLayout.panels[preferred];
        if (panel && panel.side === side && !panel.minimized) return preferred;
        return null;
    }, [panelLayout]);

    return {
        panelLayout,
        panelIdsBySide,
        movePanelToSide,
        togglePanel,
        focusPanel,
        getActivePanelId,
    };
};