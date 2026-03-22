import {Component, ComponentState} from '../types';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';
import {getDefaultControlStateForComponent} from './componentMetadata';

const VACUUM_STYLE: Record<ComponentState['vacuum'], { label: string; color: string; textColor: string }> = {
    [VACUUM_STATES.AIR]: {label: 'Air', color: '#7faefd', textColor: '#111827'},
    [VACUUM_STATES.FORE_VACUUM]: {label: 'Forevacuum', color: '#4a6180', textColor: '#ffffff'},
    [VACUUM_STATES.HIGH_VACUUM]: {label: 'Vacuum', color: '#ffffff', textColor: '#111827'},
    [VACUUM_STATES.Undefined]: {label: 'Undefined', color: '#f59e0b', textColor: '#111827'}
};

export const getDefaultControlState = (component: Component | null): ComponentState['control'] => (
    getDefaultControlStateForComponent(component?.id)
);

export const getTileLabel = (component: Component, useShortLabel = true): string =>
    useShortLabel ? component.shortLabel : component.name;

export const getVacuumDisplay = (vacuumState: ComponentState['vacuum']) => VACUUM_STYLE[vacuumState];