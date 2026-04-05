import React from 'react';
import {Tile, GridSize} from '../../types';

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface TileConnectionProps {
    tile: Tile;
    rowIndex: number;
    colIndex: number;
    gridSize: GridSize;
    strokeColor: string;
    strokeWidth: number;
    pipeWidth: number;
    pipeDepth: number;
    /** Optional per-direction pipe width overrides (e.g. for HV pump inlet side). */
    pipeWidthOverrides?: Partial<Record<Direction, number>>;
}

const TileConnection: React.FC<TileConnectionProps> = ({
                                                           tile,
                                                           rowIndex,
                                                           colIndex,
                                                           gridSize,
                                                           strokeColor,
                                                           strokeWidth,
                                                           pipeWidth,
                                                           pipeDepth,
                                                           pipeWidthOverrides = {},
                                                       }) => {
    const wallThickness = strokeWidth;
    const overlapDepth = pipeDepth + 1;

    const getPipeWidth = (dir: Direction): number =>
        pipeWidthOverrides[dir] ?? pipeWidth;

    const getWaterWidth = (dir: Direction): number =>
        getPipeWidth(dir) - wallThickness * 2;

    return (
        <>
            {/* UP Connection */}
            {tile.connections.UP && rowIndex > 0 && (
                <div
                    className="absolute top-0 left-1/2 -translate-x-1/2 z-10"
                    style={{
                        width: `${getPipeWidth('UP')}px`,
                        height: `${overlapDepth}px`,
                        transform: `translate(-50%, -${pipeDepth}px)`,
                    }}
                >
                    <div className="absolute left-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute right-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute bottom-0 left-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div
                        className="absolute bg-blue-400"
                        style={{
                            left: `${wallThickness - 1}px`,
                            bottom: `${wallThickness - 1}px`,
                            width: `${getWaterWidth('UP') + 2}px`,
                            height: `calc(100% - ${wallThickness - 1}px)`
                        }}
                    ></div>
                </div>
            )}

            {/* DOWN Connection */}
            {tile.connections.DOWN && rowIndex < gridSize.rows - 1 && (
                <div
                    className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10"
                    style={{
                        width: `${getPipeWidth('DOWN')}px`,
                        height: `${overlapDepth}px`,
                        transform: `translate(-50%, ${pipeDepth}px)`,
                    }}
                >
                    <div className="absolute left-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute right-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute top-0 left-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div
                        className="absolute bg-blue-400"
                        style={{
                            left: `${wallThickness - 1}px`,
                            top: `${wallThickness - 1}px`,
                            width: `${getWaterWidth('DOWN') + 2}px`,
                            height: `calc(100% - ${wallThickness - 1}px)`
                        }}
                    ></div>
                </div>
            )}

            {/* LEFT Connection */}
            {tile.connections.LEFT && colIndex > 0 && (
                <div
                    className="absolute left-0 top-1/2 -translate-y-1/2 z-10"
                    style={{
                        width: `${overlapDepth}px`,
                        height: `${getPipeWidth('LEFT')}px`,
                        transform: `translate(-${pipeDepth}px, -50%)`,
                    }}
                >
                    <div className="absolute left-0 top-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute left-0 bottom-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute right-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div
                        className="absolute bg-blue-400"
                        style={{
                            right: `${wallThickness - 1}px`,
                            top: `${wallThickness - 1}px`,
                            width: `calc(100% - ${wallThickness - 1}px)`,
                            height: `${getWaterWidth('LEFT') + 2}px`
                        }}
                    ></div>
                </div>
            )}

            {/* RIGHT Connection */}
            {tile.connections.RIGHT && colIndex < gridSize.cols - 1 && (
                <div
                    className="absolute right-0 top-1/2 -translate-y-1/2 z-10"
                    style={{
                        width: `${overlapDepth}px`,
                        height: `${getPipeWidth('RIGHT')}px`,
                        transform: `translate(${pipeDepth}px, -50%)`,
                    }}
                >
                    <div className="absolute left-0 top-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute left-0 bottom-0 w-full"
                         style={{height: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div className="absolute left-0 top-0 h-full"
                         style={{width: `${wallThickness}px`, backgroundColor: strokeColor}}></div>
                    <div
                        className="absolute bg-blue-400"
                        style={{
                            left: `${wallThickness - 1}px`,
                            top: `${wallThickness - 1}px`,
                            width: `calc(100% - ${wallThickness - 1}px)`,
                            height: `${getWaterWidth('RIGHT') + 2}px`
                        }}
                    ></div>
                </div>
            )}
        </>
    );
};

export default TileConnection;