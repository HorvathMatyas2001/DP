/// <reference types="vite/client" />
interface DebugTileSnapshot {
    row: number;
    col: number;
    componentId: string | null;
    control: string | null;
    vacuum: string | null;
    vacuumSides?: Partial<Record<'UP' | 'DOWN' | 'LEFT' | 'RIGHT', string>>;
    connections: Record<'UP' | 'DOWN' | 'LEFT' | 'RIGHT', boolean>;
    connectedNeighborDirections: ('UP' | 'DOWN' | 'LEFT' | 'RIGHT')[];
}

interface Window {
    dpDebug?: {
        getTile: (row: number, col: number) => DebugTileSnapshot | null;
        dumpGrid: () => DebugTileSnapshot[][];
    };
}