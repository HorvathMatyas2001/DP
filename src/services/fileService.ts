import {writeTextFile, readTextFile} from '@tauri-apps/plugin-fs';
import {Grid} from '../types';
import {COMPONENTS} from '../utils/constants';
import {getDefaultControlState} from '../utils/componentStateHelpers';
import {normalizeControlStateForComponent} from '../utils/componentMetadata';
import {VACUUM_STATES} from './simulation/vacuumPolicy';
import type {VacuumState} from './simulation/vacuumPolicy';

export interface BoardData {
    Board: {
        State: string | null;
        connections: {
            UP: boolean;
            DOWN: boolean;
            LEFT: boolean;
            RIGHT: boolean;
        };
        state: {
            vacuum: VacuumState;
            control: 'on' | 'off' | 'open' | 'closed';
            hvPumpInletDirection?: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | null;
        };
    }[][];
}

export const saveGridToFile = async (grid: Grid, filePath: string): Promise<void> => {
    const boardData: BoardData = {
        Board: grid.map(row =>
            row.map(tile => ({
                State: tile.component ? tile.component.id : null,
                connections: {
                    UP: tile.connections.UP,
                    DOWN: tile.connections.DOWN,
                    LEFT: tile.connections.LEFT,
                    RIGHT: tile.connections.RIGHT
                },
                state: {
                    vacuum: tile.state.vacuum,
                    control: tile.state.control,
                    hvPumpInletDirection: tile.state.hvPumpInletDirection ?? null,
                }
            }))
        )
    };

    await writeTextFile(filePath, JSON.stringify(boardData, null, 2));
};

export const loadGridFromFile = async (filePath: string): Promise<{
    grid: Grid;
    width: number;
    height: number;
}> => {
    const fileContent = await readTextFile(filePath);
    const boardData: BoardData = JSON.parse(fileContent);

    if (!boardData.Board || !Array.isArray(boardData.Board)) {
        throw new Error('Invalid file format: Board data not found');
    }

    const height = boardData.Board.length;
    const width = boardData.Board[0]?.length || 0;

    if (height === 0 || width === 0) {
        throw new Error('Invalid file: Empty board');
    }

    const grid = boardData.Board.map(row =>
        row.map(tileData => {
            const component = tileData.State
                ? COMPONENTS.find(c => c.id === tileData.State) || null
                : null;

            return {
                component,
                connections: {
                    UP: tileData.connections.UP || false,
                    DOWN: tileData.connections.DOWN || false,
                    LEFT: tileData.connections.LEFT || false,
                    RIGHT: tileData.connections.RIGHT || false
                },
                state: {
                    vacuum: tileData.state?.vacuum || VACUUM_STATES.AIR,
                    control: component
                        ? normalizeControlStateForComponent(component.id, tileData.state?.control)
                        : getDefaultControlState(component),
                    hvPumpInletDirection: tileData.state?.hvPumpInletDirection ?? null,
                }
            };
        })
    );

    return {grid, width, height};
};