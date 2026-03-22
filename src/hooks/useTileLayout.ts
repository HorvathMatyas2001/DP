import {useMemo} from 'react';
import {Tile} from '../types';
import {CANVAS_CONFIG} from '../utils/constants';
import {getVacuumDisplay} from '../utils/componentStateHelpers';

type ContainerDimensions = {
    width: number;
    height: number;
};

type GridSize = {
    rows: number;
    cols: number;
};

type ControlLayout = {
    showControlBadge: boolean;
    showControlText: boolean;
};

const CONTROL_TEXT_CANDIDATES = ['ON', 'OFF', 'OPEN', 'CLOSED'];

// Exported so components that receive layout as a prop can type it correctly
export type TileLayoutResult = {
    tileW: number;
    tileH: number;
    baseScale: number;
    showWarningIndicator: boolean;
    showErrorIndicator: boolean;
    showLabel: boolean;
    showVacuumBadge: boolean;
    showVacuumText: boolean;
    controlFontSize: number;
    controlMinHeight: number;
    controlMinWidth: number;
    tileInnerPadding: number;
    getControlLayout: (tile: Tile) => ControlLayout;
    strokeColor: string;
    strokeWidth: number;
    tileGap: number;
    pipeWidth: number;
    pipeDepth: number;
    labelLeftOffset: number;
    statusBadgeSize: number;
    statusBadgeRightOffset: number;
    statusBadgeGap: number;
};

export const useTileLayout = (containerDim: ContainerDimensions, gridSize: GridSize): TileLayoutResult => {
    return useMemo(() => {
        const totalGapW = (gridSize.cols - 1) * CANVAS_CONFIG.ESTIMATED_GAP;
        const totalGapH = (gridSize.rows - 1) * CANVAS_CONFIG.ESTIMATED_GAP;
        const totalPadding = CANVAS_CONFIG.INTERNAL_PADDING * 2;

        const tileW = Math.max(6, Math.floor((containerDim.width - totalPadding - totalGapW) / gridSize.cols));
        const tileH = Math.max(6, Math.floor((containerDim.height - totalPadding - totalGapH) / gridSize.rows));

        const baseScale = Math.min(tileW, tileH);
        const showWarningIndicator = tileW >= 55 && tileH >= 54;
        const showErrorIndicator = tileW >= 55 && tileH >= 54;
        const showLabel = tileW >= 30;
        const showVacuumBadge = tileW >= 18 && tileH >= 40;
        const showVacuumText = tileW >= 62 && tileH >= 46;

        const controlFontSize = Math.max(6, Math.floor(baseScale * 0.1));
        const controlMinHeight = Math.max(14, Math.floor(baseScale * 0.5));
        const controlMinWidth = Math.max(14, Math.floor(baseScale * 0.5));
        const controlHorizontalPadding = 6;
        const controlGap = 4;
        const controlHeightFits = tileH >= 46;

        const tileInnerPadding = Math.max(2, baseScale * 0.05);
        const availableBottomWidth = Math.max(0, tileW - (tileInnerPadding * 2));

        const estimateTextWidth = (text: string, fontSize: number) => {
            const averageCharacterWidth = fontSize * 0.62;
            return Math.ceil(text.length * averageCharacterWidth);
        };

        const largestControlTextWidth = Math.max(...CONTROL_TEXT_CANDIDATES.map((text) => estimateTextWidth(text, controlFontSize)));
        const controlWithTextWidth = Math.max(controlMinWidth, largestControlTextWidth + (controlHorizontalPadding * 2));

        const getControlLayout = (tile: Tile): ControlLayout => {
            const vacuumBadgeMinWidth = showVacuumBadge
                ? (showVacuumText
                    ? Math.max(
                        controlMinWidth,
                        estimateTextWidth(getVacuumDisplay(tile.state.vacuum).label, controlFontSize) + 12
                    )
                    : controlMinWidth)
                : 0;

            const requiredBottomWidthWithText = vacuumBadgeMinWidth + (showVacuumBadge ? controlGap : 0) + controlWithTextWidth;
            const requiredBottomWidthCompact = vacuumBadgeMinWidth + (showVacuumBadge ? controlGap : 0) + controlMinWidth;

            const showControlWithText = controlHeightFits && requiredBottomWidthWithText <= availableBottomWidth;
            const showControlCompact = !showControlWithText && controlHeightFits && requiredBottomWidthCompact <= availableBottomWidth;

            return {
                showControlBadge: showControlWithText || showControlCompact,
                showControlText: showControlWithText
            };
        };

        return {
            tileW,
            tileH,
            baseScale,
            showWarningIndicator,
            showErrorIndicator,
            showLabel,
            showVacuumBadge,
            showVacuumText,
            controlFontSize,
            controlMinHeight,
            controlMinWidth,
            tileInnerPadding,
            getControlLayout,
            strokeColor: '#1a1a1a',
            strokeWidth: Math.max(1, Math.floor(baseScale * 0.05)),
            tileGap: CANVAS_CONFIG.ESTIMATED_GAP,
            pipeWidth: Math.max(4, Math.floor(baseScale * 0.25)),
            pipeDepth: Math.max(1, Math.floor(baseScale * 0.05)) + (CANVAS_CONFIG.ESTIMATED_GAP / 2) + 2,
            labelLeftOffset: 4,
            statusBadgeSize: Math.max(16, baseScale * 0.2),
            statusBadgeRightOffset: 4,
            statusBadgeGap: 4
        };
    }, [containerDim.height, containerDim.width, gridSize.cols, gridSize.rows]);
};