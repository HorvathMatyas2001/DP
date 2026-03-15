import React from 'react';
import {TileStatus} from '../../types';

interface TileStatusIndicatorProps {
    status: TileStatus;
    tileSize: number;
    hideWarning?: boolean;
    hideError?: boolean;
}

const TileStatusIndicator: React.FC<TileStatusIndicatorProps> = ({
                                                                     status,
                                                                     tileSize,
                                                                     hideWarning = false,
                                                                     hideError = false
                                                                 }) => {
    const badgeSize = Math.max(16, tileSize * 0.2);
    const badgeFontSize = Math.max(10, tileSize * 0.15);

    const shouldShowWarning = status.hasWarning && !hideWarning;
    const shouldShowError = status.hasError && !hideError;

    if (!shouldShowError && !shouldShowWarning) {
        return null;
    }

    return (
        <div className="absolute top-1 right-1 flex gap-1 z-30 pointer-events-none">
            {shouldShowWarning && (
                <div
                    className="bg-yellow-400 border-2 border-yellow-600 rounded-full flex items-center justify-center font-bold shadow-sm"
                    style={{
                        width: `${badgeSize}px`,
                        height: `${badgeSize}px`,
                        fontSize: `${badgeFontSize}px`
                    }}
                    title="Warning"
                >
                    !
                </div>
            )}
            {shouldShowError && (
                <div
                    className="bg-red-500 border-2 border-red-700 rounded-full flex items-center justify-center font-bold shadow-sm"
                    style={{
                        width: `${badgeSize}px`,
                        height: `${badgeSize}px`,
                        fontSize: `${badgeFontSize}px`,
                        color: 'white'
                    }}
                    title="Error"
                >
                    ✕
                </div>
            )}
        </div>
    );
};

export default TileStatusIndicator;