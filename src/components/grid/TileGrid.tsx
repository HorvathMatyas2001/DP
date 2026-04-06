import React, {useMemo} from 'react';
import {Grid, GridSize, TilePosition} from '../../types';
import {TileLayoutResult} from '../../hooks/useTileLayout';
import {createValidationErrorMap} from '../../utils/validationHelpers';
import {createPositionKey} from '../../utils/graphTraversal';
import {getControlFlickerTiles} from '../../services/simulationService';
import {CANVAS_CONFIG} from '../../utils/constants';
import TileCell from './TileCell';
import {AppMode} from '../../types';

interface TileGridProps {
    grid: Grid;
    gridSize: GridSize;
    layout: TileLayoutResult;
    errorLookup: ReturnType<typeof createValidationErrorMap>;
    lastControlChange: TilePosition | null;
    onMouseDown: (row: number, col: number, e: React.MouseEvent) => void;
    onMouseMove: (row: number, col: number) => void;
    onMouseUp: (row: number, col: number, e: React.MouseEvent) => void;
    onContextMenu: (row: number, col: number, e: React.MouseEvent) => void;
    onControlClick: (row: number, col: number, e: React.MouseEvent) => void;
    appMode: AppMode;
    blockedTileKeys: Set<string>;
}

const TileGrid: React.FC<TileGridProps> = ({
                                               grid,
                                               gridSize,
                                               layout,
                                               errorLookup,
                                               lastControlChange,
                                               onMouseDown,
                                               onMouseMove,
                                               onMouseUp,
                                               onContextMenu,
                                               onControlClick,
                                               appMode,
                                               blockedTileKeys,
                                           }) => {
    const controlFlickerKeySet = useMemo(() => new Set(
        getControlFlickerTiles(grid, lastControlChange).map(({row, col}) => createPositionKey(row, col))
    ), [grid, lastControlChange]);

    const gridStyle = useMemo(() => ({
        display: 'grid',
        gridTemplateColumns: `repeat(${gridSize.cols}, ${layout.tileW}px)`,
        gridTemplateRows: `repeat(${gridSize.rows}, ${layout.tileH}px)`,
        gap: `${layout.tileGap}px`,
        padding: `${CANVAS_CONFIG.INTERNAL_PADDING}px`
    }), [gridSize.cols, gridSize.rows, layout.tileGap, layout.tileH, layout.tileW]);

    const tileWrapperStyle = useMemo(() => ({
        width: `${layout.tileW}px`,
        height: `${layout.tileH}px`
    }), [layout.tileH, layout.tileW]);

    const tileSurfaceStyle = useMemo(() => ({
        width: '100%',
        height: '100%',
        borderWidth: `${layout.strokeWidth}px`,
        borderStyle: 'solid' as const,
        borderColor: layout.strokeColor,
        borderRadius: `${layout.baseScale * 0.15}px`,
        padding: `${layout.tileInnerPadding}px`
    }), [layout.baseScale, layout.strokeColor, layout.strokeWidth, layout.tileInnerPadding]);

    const controlsContainerStyle = useMemo(() => ({
        fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.12))}px`,
        marginTop: 'auto'
    }), [layout.baseScale]);

    return (
        <div style={gridStyle}>
            {grid.map((row, rowIndex) =>
                row.map((tile, colIndex) => {
                    const key = createPositionKey(rowIndex, colIndex);
                    return (
                        <TileCell
                            key={key}
                            tile={tile}
                            rowIndex={rowIndex}
                            colIndex={colIndex}
                            gridSize={gridSize}
                            grid={grid}
                            layout={layout}
                            errorLookup={errorLookup}
                            isControlFlickering={controlFlickerKeySet.has(key)}
                            tileWrapperStyle={tileWrapperStyle}
                            tileSurfaceStyle={tileSurfaceStyle}
                            controlsContainerStyle={controlsContainerStyle}
                            onMouseDown={onMouseDown}
                            onMouseMove={onMouseMove}
                            onMouseUp={onMouseUp}
                            onContextMenu={onContextMenu}
                            onControlClick={onControlClick}
                            appMode={appMode}
                            showErrorBorder={blockedTileKeys.has(key)}
                        />
                    );
                })
            )}
        </div>
    );
};

export default TileGrid;