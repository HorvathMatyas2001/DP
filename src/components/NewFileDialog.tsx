import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';

interface NewFileDialogProps {
    onClose: () => void;
    onCreate: (fileName: string, width: number, height: number, path: string) => void;
}

const NewFileDialog = ({ onClose, onCreate }: NewFileDialogProps) => {
    const [fileName, setFileName] = useState('');
    const [width, setWidth] = useState(8);
    const [height, setHeight] = useState(8);
    const [path, setPath] = useState('');

    const handleBrowse = async () => {
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: 'Select Save Location',
            });

            if (selected && typeof selected === 'string') {
                setPath(selected);
            }
        } catch (error) {
            console.error('Error selecting directory:', error);
        }
    };

    const handleCreate = () => {
        if (!fileName.trim()) {
            alert('Please enter a file name');
            return;
        }
        if (!path.trim()) {
            alert('Please select a save location');
            return;
        }
        if (width < 1 || height < 1) {
            alert('Board dimensions must be at least 1x1');
            return;
        }

        onCreate(fileName, width, height, path);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 w-96">
                <h2 className="text-2xl font-bold mb-4 text-gray-800">New File</h2>

                <div className="space-y-4">
                    {/* File Name */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            File Name
                        </label>
                        <input
                            type="text"
                            value={fileName}
                            onChange={(e) => setFileName(e.target.value)}
                            placeholder="myproject"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* Board Size X */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Board Size X (Width)
                        </label>
                        <input
                            type="number"
                            value={width}
                            onChange={(e) => setWidth(parseInt(e.target.value) || 1)}
                            min="1"
                            max="50"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* Board Size Y */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Board Size Y (Height)
                        </label>
                        <input
                            type="number"
                            value={height}
                            onChange={(e) => setHeight(parseInt(e.target.value) || 1)}
                            min="1"
                            max="50"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    {/* File Location */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Save Location
                        </label>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={path}
                                onChange={(e) => setPath(e.target.value)}
                                placeholder="/path/to/folder"
                                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <button
                                onClick={handleBrowse}
                                className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
                            >
                                Browse
                            </button>
                        </div>
                    </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-3 mt-6">
                    <button
                        onClick={handleCreate}
                        className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium"
                    >
                        Create
                    </button>
                    <button
                        onClick={onClose}
                        className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition-colors font-medium"
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

export default NewFileDialog;