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

/**
 * Per-direction vacuum map for components that have two distinct vacuum zones
 * (regular valves and HV pumps). Set by the simulation during
 * recalculateSimulationState; read by visualization code so it never needs
 * to peek at neighbor tiles.
 */
export type VacuumSides = Partial<Record<'UP' | 'DOWN' | 'LEFT' | 'RIGHT', VacuumState>>;

export interface ComponentState {
    vacuum: VacuumState | null;
    control: 'on' | 'off' | 'open' | 'closed';
    hvPumpInletDirection?: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | null;
    /** Per-side vacuum for valves and HV pumps. Populated by the simulation. */
    vacuumSides?: VacuumSides;
}