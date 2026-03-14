import { Component, ComponentState } from '../types';
import { VACUUM_STATES } from '../services/simulation/vacuumPolicy';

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
    [VACUUM_STATES.AIR]: { label: 'Air', color: '#d1d5db', textColor: '#111827' },
    [VACUUM_STATES.FORE_VACUUM]: { label: 'Forevacuum', color: '#bfdbfe', textColor: '#1e3a8a' },
    [VACUUM_STATES.HIGH_VACUUM]: { label: 'Vacuum', color: '#4b5563', textColor: '#f9fafb' },
    [VACUUM_STATES.Undefined]: { label: 'Undefined', color: '#f59e0b', textColor: '#111827' }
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