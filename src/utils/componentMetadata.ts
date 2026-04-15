import type {Component, ComponentState} from '../types';
import {VACUUM_STATES} from '../services/simulation/vacuumPolicy';

// ─── Component ID classification ──────────────────────────────────────────────

const PUMP_COMPONENT_ID_LIST = ['pumping-stand', 'hv-pump', 'fore-vacuum'] as const;
const VALVE_COMPONENT_ID_LIST = ['valve', 'venting-valve'] as const;

export const PUMP_COMPONENT_IDS: ReadonlySet<string> = new Set(PUMP_COMPONENT_ID_LIST);
export const VALVE_COMPONENT_IDS: ReadonlySet<string> = new Set(VALVE_COMPONENT_ID_LIST);
export const CONTROL_COMPONENT_IDS: ReadonlySet<string> = new Set([
    ...PUMP_COMPONENT_ID_LIST,
    ...VALVE_COMPONENT_ID_LIST,
]);

type ComponentId = string | null | undefined;

const hasId = (ids: ReadonlySet<string>, componentId: ComponentId): boolean =>
    typeof componentId === 'string' && ids.has(componentId);

export const isPump = (componentId: ComponentId): boolean => hasId(PUMP_COMPONENT_IDS, componentId);

export const isValve = (componentId: ComponentId): boolean => hasId(VALVE_COMPONENT_IDS, componentId);

export const isVentingValve = (componentId: ComponentId): boolean => componentId === 'venting-valve';

export const isPumpingStand = (componentId: ComponentId): boolean => componentId === 'pumping-stand';

export const isHvPump = (componentId: ComponentId): boolean => componentId === 'hv-pump';

export const isControllable = (componentId: ComponentId): boolean => hasId(CONTROL_COMPONENT_IDS, componentId);

/**
 * True for components that need per-side vacuum tracking (vacuumSides):
 * HV pumps (inlet/outlet differ) and regular valves (open/closed can bridge
 * different pressures). Venting valves have at most one connection so they're
 * single-port.
 */
export const isDualPortComponent = (componentId: ComponentId): boolean =>
    isHvPump(componentId) || (isValve(componentId) && !isVentingValve(componentId));

// ─── Control state helpers ────────────────────────────────────────────────────

/**
 * Returns the default control state for a component.
 * Accepts either a Component object or null (convenience for call sites that
 * have the full object rather than just the id).
 */
export const getDefaultControlState = (component: Component | null): ComponentState['control'] => {
    if (!component) return 'closed';
    return isValve(component.id) ? 'closed' : 'off';
};

/**
 * Ensures a control value loaded from a file is valid for the given component type.
 * Valves use open/closed; pumps use on/off.
 */
export const normalizeControlStateForComponent = (
    componentId: ComponentId,
    control: ComponentState['control'] | undefined,
): ComponentState['control'] => {
    if (isValve(componentId)) {
        return control === 'open' ? 'open' : 'closed';
    }
    return control === 'on' ? 'on' : 'off';
};

// ─── Display helpers ──────────────────────────────────────────────────────────

const VACUUM_STYLE: Record<string, {label: string; color: string; textColor: string}> = {
    [VACUUM_STATES.AIR]:         {label: 'Air',        color: '#7faefd', textColor: '#111827'},
    [VACUUM_STATES.FORE_VACUUM]: {label: 'Forevacuum', color: '#4a6180', textColor: '#ffffff'},
    [VACUUM_STATES.HIGH_VACUUM]: {label: 'Vacuum',     color: '#ffffff', textColor: '#111827'},
    [VACUUM_STATES.Undefined]:   {label: 'Undefined',  color: '#f59e0b', textColor: '#111827'},
};

export const getVacuumDisplay = (vacuumState: ComponentState['vacuum']) =>
    vacuumState
        ? VACUUM_STYLE[vacuumState]
        : {label: '—', color: '#e5e7eb', textColor: '#111827'};

export const getTileLabel = (component: Component, useShortLabel = true): string =>
    useShortLabel ? component.shortLabel : component.name;