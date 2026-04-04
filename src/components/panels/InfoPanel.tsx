import React from 'react';
import {Tile, TilePosition} from '../../types';
import {AppMode} from '../../types';
import {getConnectionCount} from '../../utils/connectionHelpers';
import {getTileErrors, ValidationErrorMap} from '../../utils/validationHelpers';
import {getVacuumDisplay} from '../../utils/componentStateHelpers';
import {isValve, isVentingValve} from '../../utils/componentMetadata';

interface InfoPanelProps {
    selectedTile: TilePosition | null;
    tile: Tile | null;
    validationErrors: ValidationErrorMap;
    isControlFlickering: boolean;
    onControlClick: (e: React.MouseEvent) => void;
    className?: string;
    appMode: AppMode;
}

const InfoPanel: React.FC<InfoPanelProps> = ({
                                                 selectedTile,
                                                 tile,
                                                 validationErrors,
                                                 isControlFlickering,
                                                 onControlClick,
                                                 className,
                                                 appMode,
                                             }) => {
    const containerClasses = `bg-white rounded-lg shadow-lg flex flex-col overflow-hidden border border-gray-200 ${className}`;
    const isSimulation = appMode === 'simulation';

    if (!selectedTile || !tile?.component) {
        return (
            <div className={containerClasses}>
                <div className="p-4 border-b border-gray-100"><h2 className="text-lg font-bold">Info</h2></div>
                <div className="p-4 text-center text-gray-400 text-xs italic">
                    {isSimulation ? 'Right-click a component to inspect' : 'Select a component'}
                </div>
            </div>
        );
    }

    const component = tile.component;
    const connectionCount = getConnectionCount(tile);
    const errors = getTileErrors(selectedTile.row, selectedTile.col, validationErrors);

    const warningErrors = errors.filter(e => e.severity === 'warning');
    const errorErrors = errors.filter(e => e.severity === 'error');

    const hasConnectionWarning =
        connectionCount < component.minConnections || connectionCount > component.maxConnections;
    const hasAnyWarning = hasConnectionWarning || warningErrors.length > 0;

    return (
        <div
            className={`bg-white rounded-lg shadow-lg flex flex-col border border-gray-200 overflow-hidden ${className || 'w-80'}`}>
            {/* Header */}
            <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex-none">
                <h2 className="text-lg font-bold text-gray-700 truncate">Info Panel</h2>
            </div>

            {/* Scrollable Content Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-6 scrollbar-thin scrollbar-thumb-gray-300">

                {/* Component Preview */}
                <div className="flex flex-col items-center">
                    <div
                        className={`w-24 h-24 lg:w-32 lg:h-32 rounded-lg flex flex-col items-center justify-between border-2 lg:border-4 border-black shadow-md shrink-0 ${component.color}`}
                        style={{padding: '8px'}}
                    >
                        <div
                            className="bg-white border border-black px-2 py-0.5 rounded-full text-[10px] lg:text-xs font-bold truncate max-w-full">
                            {component.name}
                        </div>

                        <div className="flex flex-wrap justify-center gap-1 mt-auto">
                            {(!isValve(component.id) || isVentingValve(component.id)) && (
                                <div
                                    className="px-1.5 py-0.5 bg-white border border-black rounded text-[9px] lg:text-xs font-bold">
                                    {getVacuumDisplay(tile.state.vacuum).label}
                                </div>
                            )}
                            {component.activeElement && (
                                <div
                                    className={`px-1.5 py-0.5 border border-black rounded text-[9px] lg:text-xs font-bold text-white ${isControlFlickering ? 'control-flicker' : ''}`}
                                    style={{
                                        backgroundColor:
                                            (tile.state.control === 'on' || tile.state.control === 'open')
                                                ? '#22c55e'
                                                : '#ef4444'
                                    }}
                                >
                                    {(tile.state.control === 'on' || tile.state.control === 'off')
                                        ? tile.state.control.toUpperCase()
                                        : (tile.state.control === 'open' ? 'OPEN' : 'CLOSED')}
                                </div>
                            )}
                        </div>
                    </div>
                    <p className="mt-2 text-xs lg:text-sm font-semibold text-gray-700 text-center break-words w-full px-2">
                        {component.name}
                    </p>
                </div>

                {/* Action Controls */}
                <div className="border-t pt-4">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-gray-400 mb-3">Actions</h3>
                    <div className="space-y-2">
                        {(!isValve(component.id) || isVentingValve(component.id)) && (
                            <div
                                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 flex flex-wrap justify-between items-center gap-2">
                                <span className="text-xs font-medium text-gray-600">Vacuum:</span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-800">
                                    {getVacuumDisplay(tile.state.vacuum).label}
                                </span>
                            </div>
                        )}

                        {component.activeElement && (
                            isSimulation ? (
                                <button
                                    onClick={onControlClick}
                                    className={`w-full px-3 py-2 rounded-lg border border-gray-200 hover:bg-blue-50 hover:border-blue-300 transition-all flex flex-wrap justify-between items-center gap-2 ${isControlFlickering ? 'control-flicker' : ''}`}
                                >
                                    <span className="text-xs font-medium text-gray-600">
                                        {isValve(component.id) ? 'Valve:' : 'Power:'}
                                    </span>
                                    <span
                                        className="text-[10px] font-bold px-2 py-0.5 rounded text-white"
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
                            ) : (
                                <div className="w-full px-3 py-2 rounded-lg border border-gray-100 bg-gray-50/50 flex flex-wrap justify-between items-center gap-2">
                                    <span className="text-xs font-medium text-gray-400">
                                        {isValve(component.id) ? 'Valve:' : 'Power:'}
                                    </span>
                                    <span className="text-[10px] font-medium text-gray-400 italic">
                                        run simulation to control
                                    </span>
                                </div>
                            )
                        )}
                    </div>
                </div>

                {/* Basic Information */}
                <div className="border-t pt-4">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-gray-400 mb-2">Details</h3>
                    <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between gap-2">
                            <span className="text-gray-500">Connections:</span>
                            <span className="font-mono font-bold">{connectionCount} / {component.maxConnections}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                            <span className="text-gray-500">Min Required:</span>
                            <span className="font-mono">{component.minConnections}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                            <span className="text-gray-500">Type:</span>
                            <span className="font-medium italic truncate">{component.activeElement ? 'Active' : 'Passive'}</span>
                        </div>
                    </div>
                </div>

                {/* Warnings */}
                <div className="border-t pt-4">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-yellow-600 mb-2 flex items-center gap-1">
                        <span>⚠️</span> Warnings
                    </h3>
                    <div className="space-y-2">
                        {connectionCount < component.minConnections && (
                            <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-[10px] leading-tight text-yellow-800 break-words">
                                <strong>Insufficient:</strong> {connectionCount}/{component.minConnections} required
                            </div>
                        )}
                        {connectionCount > component.maxConnections && (
                            <div className="bg-yellow-50 border border-yellow-200 rounded p-2 text-[10px] leading-tight text-yellow-800 break-words">
                                <strong>Limit exceeded:</strong> Max {component.maxConnections} allowed
                            </div>
                        )}
                        {warningErrors.map((warning, index) => (
                            <div key={`w-${index}`} className="bg-yellow-50 border border-yellow-200 rounded p-2 text-[10px] leading-tight text-yellow-800 break-words">
                                {warning.message}
                            </div>
                        ))}
                        {!hasAnyWarning && (
                            <div className="text-[10px] text-gray-400 italic px-1">No warnings</div>
                        )}
                    </div>
                </div>

                {/* Errors */}
                <div className="border-t pt-4 pb-2">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-red-600 mb-2 flex items-center gap-1">
                        <span>❌</span> Errors
                    </h3>
                    <div className="space-y-1">
                        {errorErrors.length > 0 ? (
                            errorErrors.map((error, index) => (
                                <div key={index} className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-800">
                                    {error.message}
                                </div>
                            ))
                        ) : (
                            <div className="text-xs text-gray-500 italic">No errors detected</div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default InfoPanel;