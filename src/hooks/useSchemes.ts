import {useCallback, useState} from 'react';
import {Grid, GridSize} from '../types';
import {createEmptyGrid} from '../utils/gridHelpers';
import {recalculateSimulationState} from '../services/simulationService';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SchemeTab {
    id: string;
    name: string;
    filePath: string;
    grid: Grid;
    gridSize: GridSize;
    isDirty: boolean;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

let _tabCounter = 0;
const nextTabId = () => `tab-${++_tabCounter}`;

export const useSchemes = () => {
    const [tabs, setTabs] = useState<SchemeTab[]>([]);
    const [activeTabId, setActiveTabId] = useState<string | null>(null);

    const activeTab = tabs.find(t => t.id === activeTabId) ?? null;

    /** Open a brand-new, empty scheme and make it the active tab. */
    const openNewScheme = useCallback((
        name: string,
        filePath: string,
        rows: number,
        cols: number,
    ): string => {
        const id = nextTabId();
        const grid = createEmptyGrid(rows, cols);
        const newTab: SchemeTab = {id, name, filePath, grid, gridSize: {rows, cols}, isDirty: false};
        setTabs(prev => [...prev, newTab]);
        setActiveTabId(id);
        return id;
    }, []);

    /**
     * Open a scheme loaded from disk.
     * If the same path is already open, just focus that tab.
     * Returns the tab id that was opened/focused.
     */
    const openLoadedScheme = useCallback((
        name: string,
        filePath: string,
        grid: Grid,
        rows: number,
        cols: number,
    ): string => {
        // Check if already open — do this outside setTabs so we have the id synchronously
        let existingId: string | null = null;
        setTabs(prev => {
            const existing = prev.find(t => t.filePath === filePath && filePath !== '');
            if (existing) {
                existingId = existing.id;
                return prev;
            }
            return prev;
        });

        if (existingId) {
            setActiveTabId(existingId);
            return existingId;
        }

        // New tab — compute id before any setState so both calls use the same id
        const id = nextTabId();
        const newTab: SchemeTab = {
            id,
            name,
            filePath,
            grid: recalculateSimulationState(grid),
            gridSize: {rows, cols},
            isDirty: false,
        };
        setTabs(prev => {
            // Double-check: if somehow it appeared between the two calls, skip
            const already = prev.find(t => t.filePath === filePath && filePath !== '');
            if (already) {
                setActiveTabId(already.id);
                return prev;
            }
            return [...prev, newTab];
        });
        setActiveTabId(id);
        return id;
    }, []);

    /** Update the grid for the active tab (marks dirty). */
    const setActiveGrid = useCallback((updater: Grid | ((prev: Grid) => Grid)) => {
        setTabs(prev => prev.map(t => {
            if (t.id !== activeTabId) return t;
            const newGrid = typeof updater === 'function' ? updater(t.grid) : updater;
            return {...t, grid: newGrid, isDirty: true};
        }));
    }, [activeTabId]);

    /** Update the gridSize for the active tab. */
    const setActiveGridSize = useCallback((size: GridSize) => {
        setTabs(prev => prev.map(t =>
            t.id === activeTabId ? {...t, gridSize: size, isDirty: true} : t
        ));
    }, [activeTabId]);

    /** Mark the active tab as saved (clears dirty flag, updates path/name if changed). */
    const markSaved = useCallback((name?: string, filePath?: string) => {
        setTabs(prev => prev.map(t => {
            if (t.id !== activeTabId) return t;
            return {
                ...t,
                isDirty: false,
                name: name ?? t.name,
                filePath: filePath ?? t.filePath,
            };
        }));
    }, [activeTabId]);

    /** Close a tab by id (caller must already have confirmed with user if dirty). */
    const closeTab = useCallback((tabId: string): string | null => {
        let nextActive: string | null = null;
        setTabs(prev => {
            const idx = prev.findIndex(t => t.id === tabId);
            if (idx === -1) return prev;
            const next = prev.filter(t => t.id !== tabId);
            if (tabId === activeTabId) {
                nextActive = next.length > 0 ? next[Math.max(0, idx - 1)].id : null;
                setActiveTabId(nextActive);
            }
            return next;
        });
        return nextActive;
    }, [activeTabId]);

    return {
        tabs,
        activeTabId,
        activeTab,
        setActiveTabId,
        openNewScheme,
        openLoadedScheme,
        setActiveGrid,
        setActiveGridSize,
        markSaved,
        closeTab,
    };
};