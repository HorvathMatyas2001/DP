import React from 'react';
import {Tile, GridSize} from '../../types';

interface TileConnectionProps {
    tile: Tile;
    rowIndex: number;
    colIndex: number;
    gridSize: GridSize;
    strokeColor: string;
    strokeWidth: number;
    pipeWidth: number;
    pipeDepth: number;
}

const TileConnection: React.FC<TileConnectionProps> = ({
                                                           tile,
                                                           rowIndex,
                                                           colIndex,
                                                           gridSize,
                                                           strokeColor,
                                                           strokeWidth,
                                                           pipeWidth,
                                                           pipeDepth
                                                       }) => {
    const wallThickness = strokeWidth;
    const waterWidth = pipeWidth - (wallThickness * 2);
    const overlapDepth = pipeDepth + 1;

    return (
        <>
            {/* UP Connection */}
            {tile.connections.UP && rowIndex > 0 && (
                <div
                    className="absolute top-0 left-1/2 -translate-x-1/2 z-10"
                    style={{
                        width: `${pipeWidth}px`,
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
                            width: `${waterWidth + 2}px`,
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
                        width: `${pipeWidth}px`,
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
                            width: `${waterWidth + 2}px`,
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
                        height: `${pipeWidth}px`,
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
                            height: `${waterWidth + 2}px`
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
                        height: `${pipeWidth}px`,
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
                            height: `${waterWidth + 2}px`
                        }}
                    ></div>
                </div>
            )}
        </>
    );
};

export default TileConnection;