import React from 'react';
import {Component} from '../../types';

interface ComponentPaletteProps {
    components: Component[];
    selectedComponent: Component | null | undefined;
    onSelectComponent: (component: Component | null | undefined) => void;
    onClearGrid: () => void;
    className?: string;
    disabled?: boolean;
}

const ComponentPalette: React.FC<ComponentPaletteProps> = ({
                                                               components,
                                                               selectedComponent,
                                                               onSelectComponent,
                                                               onClearGrid,
                                                               className,
                                                               disabled = false,
                                                           }) => {
    const handleComponentClick = (component: Component) => {
        if (disabled) return;
        if (selectedComponent?.id === component.id) {
            onSelectComponent(undefined);
        } else {
            onSelectComponent(component);
        }
    };

    return (
        <div
            className={`bg-white rounded-lg shadow-lg flex flex-col overflow-hidden border border-gray-200 ${className}`}>
            <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-700">Tools</h2>
                {disabled && (
                    <span className="text-[10px] text-gray-400 font-medium italic">editor only</span>
                )}
            </div>

            {/* Scrollable Area */}
            <div className={`flex-1 overflow-y-auto p-3 space-y-2 ${disabled ? 'opacity-40 pointer-events-none select-none' : ''}`}>
                {/* Eraser Button */}
                <button
                    onClick={() => onSelectComponent(selectedComponent === null ? undefined : null)}
                    disabled={disabled}
                    className={`w-full p-2 rounded-md flex items-center gap-2 transition-all border-2 ${
                        selectedComponent === null
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-transparent bg-gray-100 hover:bg-gray-200'
                    }`}
                >
                    <span className="text-xl">🚫</span>
                    <span className="font-medium text-gray-700 text-sm">Eraser</span>
                </button>

                {components.map((component) => (
                    <button
                        key={component.id}
                        onClick={() => handleComponentClick(component)}
                        disabled={disabled}
                        className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all ${
                            selectedComponent?.id === component.id
                                ? 'border-white ring-2 ring-blue-500 shadow-sm scale-[0.98]'
                                : 'border-transparent hover:brightness-105'
                        } ${component.color}`}
                    >
                        <span className="text-lg">{component.icon || '📦'}</span>
                        <span className="font-medium text-white text-xs truncate">{component.name}</span>
                    </button>
                ))}

                {/* Clear Grid moved inside scroll list */}
                <div className="pt-4 mt-2 border-t border-gray-100">
                    <button
                        onClick={onClearGrid}
                        disabled={disabled}
                        className="w-full p-2 bg-red-50 text-red-600 border border-red-200 rounded-md hover:bg-red-600 hover:text-white transition-all text-xs font-bold"
                    >
                        Clear Grid
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ComponentPalette;