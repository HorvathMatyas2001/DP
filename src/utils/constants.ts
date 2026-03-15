import {Component} from '../types';

export const DIMENSION_LIMITS = {
    X_MIN: 2,
    Y_MIN: 2,
    X_MAX: 10,
    Y_MAX: 10,
} as const;

export const CANVAS_CONFIG = {
    INTERNAL_PADDING: 20,
    ESTIMATED_GAP: 4,
} as const;

export const COMPONENTS: Component[] = [
    {
        id: 'pipe',
        name: 'Pipe',
        color: 'bg-slate-400',
        icon: '',
        minConnections: 2,
        maxConnections: 4,
        activeElement: false
    },
    {
        id: 'chamber',
        name: 'Chamber',
        color: 'bg-indigo-500',
        icon: '',
        minConnections: 1,
        maxConnections: 4,
        activeElement: false
    },
    {
        id: 'gauge',
        name: 'Gauge',
        color: 'bg-amber-400',
        icon: '',
        minConnections: 1,
        maxConnections: 1,
        activeElement: false
    },
    {
        id: 'hv-pump',
        name: 'H.V. Pump',
        color: 'bg-cyan-600',
        icon: '',
        minConnections: 2,
        maxConnections: 2,
        activeElement: true
    },
    {
        id: 'pumping-stand',
        name: 'Pumping stand',
        color: 'bg-emerald-600',
        icon: '',
        minConnections: 1,
        maxConnections: 1,
        activeElement: true
    },
    {
        id: 'fore-vacuum',
        name: 'Fore vacuum pump',
        color: 'bg-blue-700',
        icon: '',
        minConnections: 1,
        maxConnections: 1,
        activeElement: true
    },
    {
        id: 'valve',
        name: 'Valve',
        color: 'bg-rose-500',
        icon: '',
        minConnections: 2,
        maxConnections: 2,
        activeElement: true
    },
    {
        id: 'venting-valve',
        name: 'Venting valve',
        color: 'bg-orange-500',
        icon: '',
        minConnections: 1,
        maxConnections: 1,
        activeElement: true
    },
];