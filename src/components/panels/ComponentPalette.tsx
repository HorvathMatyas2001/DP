import React from 'react';
import { Component } from '../../types';

interface ComponentPaletteProps {
    components: Component[];
    selectedComponent: Component | null | undefined;
    onSelectComponent: (component: Component | null | undefined) => void;
    onClearGrid: () => void;
}

const ComponentPalette: React.FC<ComponentPaletteProps> = ({
                                                               components,
                                                               selectedComponent,
                                                               onSelectComponent,
                                                               onClearGrid
                                                           }) => {
    const handleComponentClick = (component: Component) => {
        if (selectedComponent?.id === component.id) {
            onSelectComponent(undefined);
        } else {
            onSelectComponent(component);
        }
    };

    return (
        <div className="bg-white rounded-lg shadow-lg p-6 w-64">
            <h2 className="text-xl font-semibold mb-4 text-gray-700">Tools</h2>
            <div className="space-y-2">
                {/* Eraser/Remove */}
                <button
                    onClick={() => onSelectComponent(null)}
                    className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all mb-4 ${
                        selectedComponent === null
                            ? 'ring-4 ring-blue-500 scale-105 bg-white border-2 border-gray-300'
                            : 'bg-gray-100 hover:bg-gray-200 border border-transparent'
                    }`}
                >
                    <span className="text-2xl">🚫</span>
                    <span className="font-medium text-gray-700">Remove (Eraser)</span>
                </button>

                <hr className="mb-4 border-gray-200" />

                {components.map((component) => (
                    <button
                        key={component.id}
                        onClick={() => handleComponentClick(component)}
                        className={`w-full p-3 rounded-lg flex items-center gap-3 transition-all ${
                            selectedComponent?.id === component.id
                                ? 'ring-4 ring-blue-400 scale-105 shadow-md'
                                : 'hover:brightness-110'
                        } ${component.color}`}
                    >
                        <span className="text-xl text-white">{component.icon}</span>
                        <span className="font-medium text-white text-sm">{component.name}</span>
                    </button>
                ))}
            </div>

            <button
                onClick={onClearGrid}
                className="w-full mt-6 p-3 bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-600 hover:text-white transition-all font-semibold"
            >
                Clear Grid
            </button>
        </div>
    );
};

export default ComponentPalette;