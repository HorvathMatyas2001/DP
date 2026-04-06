import type {ComponentState} from '../types';

interface ControlDisplay {
    label: string;
    color: string;
}

const CONTROL_DISPLAY: Record<ComponentState['control'], ControlDisplay> = {
    on:     {label: 'ON',     color: '#22c55e'},
    off:    {label: 'OFF',    color: '#ef4444'},
    open:   {label: 'OPEN',   color: '#22c55e'},
    closed: {label: 'CLOSED', color: '#ef4444'},
};

export const getControlDisplay = (control: ComponentState['control']): ControlDisplay =>
    CONTROL_DISPLAY[control];