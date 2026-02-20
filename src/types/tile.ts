import { Component, ComponentState } from './component';

export interface TileConnections {
    UP: boolean;
    DOWN: boolean;
    LEFT: boolean;
    RIGHT: boolean;
}

export interface Tile {
    component: Component | null;
    connections: TileConnections;
    state: ComponentState;
}

export interface TilePosition {
    row: number;
    col: number;
}

export interface TileStatus {
    hasWarning: boolean;
    hasError: boolean;
}