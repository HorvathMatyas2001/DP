import { Component, ComponentState } from '../types';

const CLOSED_BY_DEFAULT = new Set(['valve', 'venting-valve']);

const TILE_LABELS: Record<string, string> = {
    'fore-vacuum': 'F.P',
    'hv-pump': 'H.V.P',
    'pumping-stand': 'P.S',
    valve: 'VLV',
    'venting-valve': 'V.V',
    chamber: 'CHM',
    gauge: 'G',
    pipe: 'P'
};

const VACUUM_STYLE: Record<ComponentState['vacuum'], { label: string; color: string; textColor: string }> = {
    air: { label: 'Air', color: '#d1d5db', textColor: '#111827' },
    forevacuum: { label: 'Forevacuum', color: '#bfdbfe', textColor: '#1e3a8a' },
    vacuum: { label: 'Vacuum', color: '#4b5563', textColor: '#f9fafb' },
    unknown: { label: 'Unknown', color: '#f59e0b', textColor: '#111827' }
};

export const getDefaultControlState = (component: Component | null): ComponentState['control'] => {
    if (!component) {
        return 'closed';
    }

    return CLOSED_BY_DEFAULT.has(component.id) ? 'closed' : 'off';
};

export const getTileLabel = (component: Component, useShortLabel = true): string => {
    if (!useShortLabel) {
        return component.name;
    }

    return TILE_LABELS[component.id] ?? component.name;
};

export const getVacuumDisplay = (vacuumState: ComponentState['vacuum']) => VACUUM_STYLE[vacuumState];