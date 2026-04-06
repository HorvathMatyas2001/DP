import React from 'react';
import {Grid, Tile} from '../../types';
import {TileLayoutResult} from '../../hooks/useTileLayout';
import TileConnection from '../tile/TileConnection';
import TileStatusIndicator from '../tile/TileStatusIndicator';
import {getTileLabel, getVacuumDisplay} from '../../utils/componentStateHelpers';
import {createValidationErrorMap, getTileStatus} from '../../utils/validationHelpers';
import {isControllable, isHvPump, isValve, isVentingValve} from '../../utils/componentMetadata';
import {getValveSegments, getValveSplitAxis} from '../../utils/valveVisualization';
import {getHvPumpSegments, getIncomingHvPumpInletDirections} from '../../utils/hvPumpHelpers';
import {GridSize} from '../../types';
import {AppMode} from '../../types/appMode.ts';

interface GridTileProps {
    tile: Tile;
    rowIndex: number;
    colIndex: number;
    gridSize: GridSize;
    grid: Grid;
    layout: TileLayoutResult;
    errorLookup: ReturnType<typeof createValidationErrorMap>;
    isControlFlickering: boolean;
    tileWrapperStyle: React.CSSProperties;
    tileSurfaceStyle: React.CSSProperties;
    controlsContainerStyle: React.CSSProperties;
    onMouseDown: (row: number, col: number, e: React.MouseEvent) => void;
    onMouseMove: (row: number, col: number) => void;
    onMouseUp: (row: number, col: number, e: React.MouseEvent) => void;
    onContextMenu: (row: number, col: number, e: React.MouseEvent) => void;
    onControlClick: (row: number, col: number, e: React.MouseEvent) => void;
    appMode: AppMode;
    /**
     * When true, this specific tile shows a red border.
     * Computed by TileGrid from blockedTileKeys — only tiles that were
     * faulty at the moment the user clicked play get this flag.
     */
    showErrorBorder: boolean;
}

const GridTile: React.FC<GridTileProps> = ({
                                               tile,
                                               rowIndex,
                                               colIndex,
                                               gridSize,
                                               grid,
                                               layout,
                                               errorLookup,
                                               isControlFlickering,
                                               tileWrapperStyle,
                                               tileSurfaceStyle,
                                               controlsContainerStyle,
                                               onMouseDown,
                                               onMouseMove,
                                               onMouseUp,
                                               onContextMenu,
                                               onControlClick,
                                               appMode,
                                               showErrorBorder,
                                           }) => {
    const tileStatus = getTileStatus(tile, rowIndex, colIndex, errorLookup);
    const isSimulation = appMode === 'simulation';

    const visibleStatusBadgeCount =
        (tileStatus.hasError && layout.showErrorIndicator ? 1 : 0) +
        (tileStatus.hasWarning && layout.showWarningIndicator ? 1 : 0);

    const statusBadgeReserve = visibleStatusBadgeCount > 0
        ? (visibleStatusBadgeCount * layout.statusBadgeSize) +
        ((visibleStatusBadgeCount - 1) * layout.statusBadgeGap) +
        layout.statusBadgeRightOffset +
        layout.labelLeftOffset
        : 0;

    const vacuumDisplay = getVacuumDisplay(tile.state.vacuum);
    const isRegularValve = tile.component?.id === 'valve';
    const isHvPumpTile = isHvPump(tile.component?.id);

    const valveSegments = isRegularValve
        ? getValveSegments(grid, tile, rowIndex, colIndex)
        : [];
    const hvPumpSegments = isHvPumpTile
        ? getHvPumpSegments(grid, tile, rowIndex, colIndex)
        : [];

    const showValveSplitBadge = layout.showVacuumBadge && isRegularValve && valveSegments.length === 2;
    const showHvPumpSplitBadge = layout.showVacuumBadge && isHvPumpTile && hvPumpSegments.length === 2;
    const showVacuumBadgeForTile = layout.showVacuumBadge
        && (!isValve(tile.component?.id) || isVentingValve(tile.component?.id))
        && !isHvPumpTile;

    const controlLayout = layout.getControlLayout(tile);

    const inletPipeWidth = Math.round(layout.pipeWidth * 1.65);
    const inletDir = hvPumpSegments.find(s => s.isInlet)?.direction ?? null;

    const ownHvPumpOverrides: Partial<Record<'UP' | 'DOWN' | 'LEFT' | 'RIGHT', number>> =
        isHvPumpTile && inletDir ? {[inletDir]: inletPipeWidth} : {};

    const neighborHvPumpOverrides = getIncomingHvPumpInletDirections(
        grid, rowIndex, colIndex, inletPipeWidth,
    );

    const hvPumpPipeWidths = {...neighborHvPumpOverrides, ...ownHvPumpOverrides};

    const tileCursor = isSimulation ? 'default' : 'pointer';

    // Red border: only when this tile was explicitly flagged at the blocked attempt
    const effectiveSurfaceStyle: React.CSSProperties = showErrorBorder
        ? {...tileSurfaceStyle, borderColor: '#ef4444', borderWidth: `${Math.max(layout.strokeWidth, 2)}px`}
        : tileSurfaceStyle;

    return (
        <div
            className="relative"
            style={tileWrapperStyle}
        >
            <div
                onMouseDown={(e) => onMouseDown(rowIndex, colIndex, e)}
                onMouseMove={() => onMouseMove(rowIndex, colIndex)}
                onMouseUp={(e) => onMouseUp(rowIndex, colIndex, e)}
                onContextMenu={(e) => onContextMenu(rowIndex, colIndex, e)}
                className={`transition-all flex flex-col items-center justify-between select-none relative z-20 ${
                    tile.component ? tile.component.color : 'bg-white'
                } ${isSimulation ? '' : 'hover:brightness-95'}`}
                style={{...effectiveSurfaceStyle, cursor: tileCursor}}
            >
                {/* Label */}
                {tile.component && layout.showLabel && (
                    <div
                        className="absolute top-1 left-1 bg-white border border-black px-1.5 py-0.5 rounded-full z-30 pointer-events-none shadow-sm"
                        style={{
                            fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.18))}px`,
                            maxWidth: `calc(100% - ${layout.labelLeftOffset}px - ${statusBadgeReserve}px)`,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontWeight: '700',
                            lineHeight: '1'
                        }}
                    >
                        {getTileLabel(tile.component, layout.tileW < 120)}
                    </div>
                )}

                {/* Status indicator (warning / error badges) */}
                {tile.component && (
                    <TileStatusIndicator
                        status={tileStatus}
                        tileSize={layout.baseScale}
                        hideWarning={!layout.showWarningIndicator}
                        hideError={!layout.showErrorIndicator}
                    />
                )}

                {/* Bottom controls row */}
                {tile.component && layout.showVacuumBadge && (
                    <div
                        className="w-full flex items-end justify-between gap-1 z-30 mt-auto"
                        style={controlsContainerStyle}
                    >
                        {/* Split-vacuum badge for regular valves */}
                        {showValveSplitBadge && (
                            <div
                                className="rounded font-bold border border-black text-center flex-1 overflow-hidden"
                                style={{
                                    minHeight: `${layout.controlMinHeight}px`,
                                    display: 'flex',
                                    flexDirection: getValveSplitAxis(valveSegments) === 'vertical' ? 'column' : 'row',
                                    overflow: 'hidden'
                                }}
                            >
                                {valveSegments.map(({direction, vacuum}, index) => {
                                    const sideDisplay = getVacuumDisplay(vacuum);
                                    const splitAxis = getValveSplitAxis(valveSegments);
                                    return (
                                        <div
                                            key={`${direction}-${vacuum}`}
                                            className="flex-1 flex items-center justify-center"
                                            style={{
                                                fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.09))}px`,
                                                backgroundColor: sideDisplay.color,
                                                color: sideDisplay.textColor,
                                                borderTop: splitAxis === 'vertical' && index > 0 ? '1px solid #111827' : 'none',
                                                borderLeft: splitAxis === 'horizontal' && index > 0 ? '1px solid #111827' : 'none'
                                            }}
                                            title={`${direction}: ${sideDisplay.label}`}
                                        >
                                            {layout.showVacuumText ? sideDisplay.label : ''}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Split-vacuum badge for HV pump */}
                        {showHvPumpSplitBadge && (
                            <div
                                className="rounded font-bold border border-black text-center flex-1 overflow-hidden"
                                style={{
                                    minHeight: `${layout.controlMinHeight}px`,
                                    display: 'flex',
                                    flexDirection: getValveSplitAxis(hvPumpSegments) === 'vertical' ? 'column' : 'row',
                                    overflow: 'hidden'
                                }}
                            >
                                {hvPumpSegments.map(({direction, vacuum, isInlet}, index) => {
                                    const sideDisplay = getVacuumDisplay(vacuum);
                                    const splitAxis = getValveSplitAxis(hvPumpSegments);
                                    return (
                                        <div
                                            key={`${direction}-${vacuum}-${isInlet}`}
                                            style={{
                                                flex: isInlet ? 2 : 1,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.09))}px`,
                                                backgroundColor: sideDisplay.color,
                                                color: sideDisplay.textColor,
                                                borderTop: splitAxis === 'vertical' && index > 0 ? '1px solid #111827' : 'none',
                                                borderLeft: splitAxis === 'horizontal' && index > 0 ? '1px solid #111827' : 'none'
                                            }}
                                            title={`${isInlet ? 'Inlet' : 'Outlet'} (${direction}): ${sideDisplay.label}`}
                                        >
                                            {layout.showVacuumText ? sideDisplay.label : ''}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Vacuum badge for non-valve, non-hv-pump tiles */}
                        {showVacuumBadgeForTile && (
                            <div
                                className="px-1.5 py-0.5 rounded font-bold border border-black text-center flex-1 overflow-hidden"
                                style={{
                                    fontSize: `${Math.max(6, Math.floor(layout.baseScale * 0.1))}px`,
                                    minHeight: `${layout.controlMinHeight}px`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    overflow: 'hidden',
                                    backgroundColor: vacuumDisplay.color,
                                    color: vacuumDisplay.textColor
                                }}
                            >
                                {layout.showVacuumText ? (
                                    <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                                        {vacuumDisplay.label}
                                    </span>
                                ) : ''}
                            </div>
                        )}

                        {/* ON/OFF or OPEN/CLOSED control button */}
                        {controlLayout.showControlBadge && isControllable(tile.component.id) && (
                            <button
                                onClick={(e) => onControlClick(rowIndex, colIndex, e)}
                                className={`rounded font-bold border border-black text-white flex items-center justify-center ${isControlFlickering ? 'control-flicker' : ''} ${
                                    isSimulation
                                        ? 'hover:brightness-110 active:scale-95 cursor-pointer'
                                        : 'cursor-not-allowed opacity-70'
                                }`}
                                title={isSimulation ? undefined : 'Enter simulation mode to control'}
                                style={{
                                    fontSize: `${layout.controlFontSize}px`,
                                    minHeight: `${layout.controlMinHeight}px`,
                                    minWidth: `${layout.controlMinWidth}px`,
                                    padding: controlLayout.showControlText ? '2px 6px' : '2px',
                                    lineHeight: 1,
                                    backgroundColor:
                                        (tile.state.control === 'on' || tile.state.control === 'open')
                                            ? '#22c55e'
                                            : '#ef4444'
                                }}
                            >
                                {controlLayout.showControlText
                                    ? (tile.state.control === 'on' ? 'ON'
                                        : tile.state.control === 'off' ? 'OFF'
                                            : tile.state.control === 'open' ? 'OPEN'
                                                : 'CLOSED')
                                    : ''}
                            </button>
                        )}
                    </div>
                )}

                {/* Pipe connections between tiles */}
                <TileConnection
                    tile={tile}
                    rowIndex={rowIndex}
                    colIndex={colIndex}
                    gridSize={gridSize}
                    strokeColor={layout.strokeColor}
                    strokeWidth={layout.strokeWidth}
                    pipeWidth={layout.pipeWidth}
                    pipeDepth={layout.pipeDepth}
                    pipeWidthOverrides={hvPumpPipeWidths}
                />
            </div>
        </div>
    );
};

export default GridTile;