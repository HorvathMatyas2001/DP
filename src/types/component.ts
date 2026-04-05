import type {VacuumState} from '../services/simulation/vacuumPolicy';

export interface Component {
    id: string;
    name: string;
    shortLabel: string;
    color: string;
    icon: string;
    minConnections: number;
    maxConnections: number;
    activeElement: boolean;
}

export interface ComponentState {
    vacuum: VacuumState;
    control: 'on' | 'off' | 'open' | 'closed';
    hvPumpInletDirection?: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | null;
}