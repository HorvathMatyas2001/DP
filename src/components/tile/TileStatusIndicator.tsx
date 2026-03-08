import React from 'react';
import { TileStatus } from '../../types';

interface TileStatusIndicatorProps {
    status: TileStatus;
    tileSize: number;
    hideWarning?: boolean;
}

const TileStatusIndicator: React.FC<TileStatusIndicatorProps> = ({ status, tileSize, hideWarning = false }) => {
    const shouldShowWarning = status.hasWarning && !hideWarning;

    if (!shouldShowWarning && !status.hasError) {
        return null;
    }

    return (
        <div className="absolute top-1 right-1 flex gap-1 z-30 pointer-events-none">
            {shouldShowWarning && (
                <div
                    className="bg-yellow-400 border-2 border-yellow-600 rounded-full flex items-center justify-center font-bold shadow-sm"
                    style={{
                        width: `${Math.max(16, tileSize * 0.2)}px`,
                        height: `${Math.max(16, tileSize * 0.2)}px`,
                        fontSize: `${Math.max(10, tileSize * 0.15)}px`
                    }}
                    title="Warning"
                >
                    !
                </div>
            )}
            {status.hasError && (
                <div
                    className="bg-red-500 border-2 border-red-700 rounded-full flex items-center justify-center font-bold shadow-sm"
                    style={{
                        width: `${Math.max(16, tileSize * 0.2)}px`,
                        height: `${Math.max(16, tileSize * 0.2)}px`,
                        fontSize: `${Math.max(10, tileSize * 0.15)}px`,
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