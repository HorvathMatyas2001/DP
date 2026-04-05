import type {ComponentState} from '../types';

const PUMP_COMPONENT_ID_LIST = ['pumping-stand', 'hv-pump', 'fore-vacuum'] as const;
const VALVE_COMPONENT_ID_LIST = ['valve', 'venting-valve'] as const;

export const PUMP_COMPONENT_IDS: ReadonlySet<string> = new Set(PUMP_COMPONENT_ID_LIST);
export const VALVE_COMPONENT_IDS: ReadonlySet<string> = new Set(VALVE_COMPONENT_ID_LIST);
export const CONTROL_COMPONENT_IDS: ReadonlySet<string> = new Set([
    ...PUMP_COMPONENT_ID_LIST,
    ...VALVE_COMPONENT_ID_LIST
]);

type ComponentId = string | null | undefined;

const hasId = (ids: ReadonlySet<string>, componentId: ComponentId): boolean => (
    typeof componentId === 'string' && ids.has(componentId)
);

export const isPump = (componentId: ComponentId): boolean => hasId(PUMP_COMPONENT_IDS, componentId);

export const isValve = (componentId: ComponentId): boolean => hasId(VALVE_COMPONENT_IDS, componentId);

export const isVentingValve = (componentId: ComponentId): boolean => componentId === 'venting-valve';

export const isPumpingStand = (componentId: ComponentId): boolean => componentId === 'pumping-stand';

export const isHvPump = (componentId: ComponentId): boolean => componentId === 'hv-pump';

export const isControllable = (componentId: ComponentId): boolean => hasId(CONTROL_COMPONENT_IDS, componentId);

export const getDefaultControlStateForComponent = (
    componentId: ComponentId
): ComponentState['control'] => {
    if (!componentId) {
        return 'closed';
    }

    return isValve(componentId) ? 'closed' : 'off';
};

export const normalizeControlStateForComponent = (
    componentId: ComponentId,
    control: ComponentState['control'] | undefined
): ComponentState['control'] => {
    if (isValve(componentId)) {
        return control === 'open' ? 'open' : 'closed';
    }

    return control === 'on' ? 'on' : 'off';
};