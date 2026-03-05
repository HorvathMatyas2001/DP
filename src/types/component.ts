export interface Component {
    id: string;
    name: string;
    color: string;
    icon: string;
    minConnections: number;
    maxConnections: number;
    activeElement: boolean;
}

export interface ComponentState {
    vacuum: 'vacuum' | 'forevacuum' | 'air';
    control: 'on' | 'off' | 'open' | 'closed';
}