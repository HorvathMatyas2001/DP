import React from 'react';
import { Tile, TilePosition} from '../../types';
import { getConnectionCount } from '../../utils/connectionHelpers';

interface InfoPanelProps {
    selectedTile: TilePosition | null;
    tile: Tile | null;
    onVacuumClick: (e: React.MouseEvent) => void;
    onControlClick: (e: React.MouseEvent) => void;
}

const InfoPanel: React.FC<InfoPanelProps> = ({
                                                 selectedTile,
                                                 tile,
                                                 onVacuumClick,
                                                 onControlClick
                                             }) => {
    if (!selectedTile || !tile?.component) {
        return (
            <div className="bg-white rounded-lg shadow-lg p-6 w-80">
                <h2 className="text-xl font-semibold mb-4 text-gray-700">Info Panel</h2>
                <div className="text-center text-gray-500 py-8">
                    <p className="text-sm">Right-click on a component tile to view details</p>
                </div>
            </div>
        );
    }

    const component = tile.component;
    const connectionCount = getConnectionCount(tile);

    return (
        <div className="bg-white rounded-lg shadow-lg p-6 w-80">
            <h2 className="text-xl font-semibold mb-4 text-gray-700">Info Panel</h2>

            <div className="space-y-4">
                {/* Component Preview */}
                <div className="flex flex-col items-center">
                    <div
                        className={`w-32 h-32 rounded-lg flex flex-col items-center justify-between border-4 border-black shadow-md ${component.color}`}
                        style={{ padding: '8px' }}
                    >
                        <div className="bg-white border border-black px-2 py-1 rounded-full text-xs font-bold">
                            {component.name}
                        </div>

                        <div className="flex gap-2 mt-auto">
                            <div className="px-2 py-1 bg-white border border-black rounded text-xs font-bold">
                                {tile.state.vacuum === 'vacuum' ? 'VAC' : 'AIR'}
                            </div>
                            {component.activeElement && (
                                <div
                                    className="px-2 py-1 border border-black rounded text-xs font-bold text-white"
                                    style={{
                                        backgroundColor:
                                            (tile.state.control === 'on' || tile.state.control === 'open')
                                                ? '#22c55e'
                                                : '#ef4444'
                                    }}
                                >
                                    {tile.state.control === 'on' ? 'ON' :
                                        tile.state.control === 'off' ? 'OFF' :
                                            tile.state.control === 'open' ? 'OPEN' : 'CLOSED'}
                                </div>
                            )}
                        </div>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-gray-700">{component.name}</p>
                </div>

                {/* Action Controls */}
                <div className="border-t pt-4">
                    <h3 className="font-semibold text-sm mb-2">Actions</h3>
                    <div className="space-y-2">
                        <button
                            onClick={onVacuumClick}
                            className="w-full px-3 py-2 rounded-lg border-2 border-gray-300 hover:border-blue-400 transition-colors flex justify-between items-center"
                        >
                            <span className="text-sm font-medium">Vacuum State:</span>
                            <span className="text-sm font-bold px-2 py-1 rounded bg-gray-100">
                                {tile.state.vacuum === 'vacuum' ? 'VACUUM' : 'AIR'}
                            </span>
                        </button>

                        {component.activeElement && (
                            <button
                                onClick={onControlClick}
                                className="w-full px-3 py-2 rounded-lg border-2 border-gray-300 hover:border-blue-400 transition-colors flex justify-between items-center"
                            >
                                <span className="text-sm font-medium">
                                    {['valve', 'venting-valve'].includes(component.id) ? 'Valve:' : 'Power:'}
                                </span>
                                <span
                                    className="text-sm font-bold px-2 py-1 rounded text-white"
                                    style={{
                                        backgroundColor:
                                            (tile.state.control === 'on' || tile.state.control === 'open')
                                                ? '#22c55e'
                                                : '#ef4444'
                                    }}
                                >
                                    {tile.state.control.toUpperCase()}
                                </span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Basic Information */}
                <div className="border-t pt-4">
                    <h3 className="font-semibold text-sm mb-2">Basic Information</h3>
                    <div className="space-y-1 text-sm">
                        <div className="flex justify-between">
                            <span className="text-gray-600">Current Connections:</span>
                            <span className="font-semibold">{connectionCount}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">Min Connections:</span>
                            <span className="font-semibold">{component.minConnections}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">Max Connections:</span>
                            <span className="font-semibold">{component.maxConnections}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">Active Element:</span>
                            <span className="font-semibold">{component.activeElement ? 'Yes' : 'No'}</span>
                        </div>
                    </div>
                </div>

                {/* Warnings */}
                <div className="border-t pt-4">
                    <h3 className="font-semibold text-sm mb-2 text-yellow-700">⚠️ Warnings</h3>
                    <div className="space-y-1">
                        {connectionCount < component.minConnections && (
                            <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-xs text-yellow-800">
                                Insufficient connections: {connectionCount}/{component.minConnections} minimum
                            </div>
                        )}
                        {connectionCount > component.maxConnections && (
                            <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-xs text-yellow-800">
                                Too many connections: {connectionCount}/{component.maxConnections} maximum
                            </div>
                        )}
                        {connectionCount >= component.minConnections && connectionCount <= component.maxConnections && (
                            <div className="text-xs text-gray-500 italic">No warnings</div>
                        )}
                    </div>
                </div>

                {/* Errors */}
                <div className="border-t pt-4">
                    <h3 className="font-semibold text-sm mb-2 text-red-700">❌ Errors</h3>
                    <div className="text-xs text-gray-500 italic">
                        No errors detected
                    </div>
                    <div className="text-xs text-gray-400 mt-2">
                        (Error detection will be expanded)
                    </div>
                </div>
            </div>
        </div>
    );
};

export default InfoPanel;