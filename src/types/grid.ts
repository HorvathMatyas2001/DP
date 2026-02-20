import { Tile } from './tile';

export interface GridSize {
    rows: number;
    cols: number;
}

export type Grid = Tile[][];