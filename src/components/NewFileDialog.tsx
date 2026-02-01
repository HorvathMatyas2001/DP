import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';

interface NewFileDialogProps {
    onClose: () => void;
    onCreate: (fileName: string, width: number, height: number, path: string) => void;
}

const NewFileDialog = ({ onClose, onCreate }: NewFileDialogProps) => {
    // Dimension restrictions
    const X_MIN_DIMENSION = 2;
    const Y_MIN_DIMENSION = 2;
    const X_MAX_DIMENSION = 10;
    const Y_MAX_DIMENSION = 10;

    const [fileName, setFileName] = useState('');
    const [width, setWidth] = useState(8);
    const [height, setHeight] = useState(8);
    const [path, setPath] = useState('');

    // Validation states
    const [fileNameError, setFileNameError] = useState('');
    const [widthError, setWidthError] = useState('');
    const [heightError, setHeightError] = useState('');
    const [pathError, setPathError] = useState('');

    // Validate file name (alphanumeric only)
    const validateFileName = (name: string) => {
        if (!name.trim()) {
            setFileNameError('File name is required');
            return false;
        }
        if (!/^[a-zA-Z0-9]+$/.test(name)) {
            setFileNameError('Only alphanumeric characters (a-z, A-Z, 0-9) are allowed');
            return false;
        }
        setFileNameError('');
        return true;
    };

    // Validate width
    const validateWidth = (w: number) => {
        if (w < X_MIN_DIMENSION || w > X_MAX_DIMENSION) {
            setWidthError(`Width must be between ${X_MIN_DIMENSION} and ${X_MAX_DIMENSION}`);
            return false;
        }
        setWidthError('');
        return true;
    };

    // Validate height
    const validateHeight = (h: number) => {
        if (h < Y_MIN_DIMENSION || h > Y_MAX_DIMENSION) {
            setHeightError(`Height must be between ${Y_MIN_DIMENSION} and ${Y_MAX_DIMENSION}`);
            return false;
        }
        setHeightError('');
        return true;
    };

    // Validate path
    const validatePath = (p: string) => {
        if (!p.trim()) {
            setPathError('Save location is required');
            return false;
        }
        setPathError('');
        return true;
    };

    const handleFileNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const name = e.target.value;
        setFileName(name);
        validateFileName(name);
    };

    const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const w = parseInt(e.target.value) || X_MIN_DIMENSION;
        setWidth(w);
        validateWidth(w);
    };

    const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const h = parseInt(e.target.value) || Y_MIN_DIMENSION;
        setHeight(h);
        validateHeight(h);
    };

    const handlePathChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const p = e.target.value;
        setPath(p);
        validatePath(p);
    };

    const handleBrowse = async () => {
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: 'Select Save Location',
            });

            if (selected && typeof selected === 'string') {
                setPath(selected);
                validatePath(selected);
            }
        } catch (error) {
            console.error('Error selecting directory:', error);
        }
    };

    const handleCreate = () => {
        // Validate all fields
        const isFileNameValid = validateFileName(fileName);
        const isWidthValid = validateWidth(width);
        const isHeightValid = validateHeight(height);
        const isPathValid = validatePath(path);

        if (!isFileNameValid || !isWidthValid || !isHeightValid || !isPathValid) {
            return;
        }

        // Create the full file path
        const fullPath = path.endsWith('/') || path.endsWith('\\')
            ? `${path}${fileName}.json`
            : `${path}/${fileName}.json`;

        console.log('Creating new file:', { fileName, width, height, path: fullPath });

        onCreate(fileName, width, height, fullPath);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 w-[480px]">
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
                            onChange={handleFileNameChange}
                            placeholder="myproject"
                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                fileNameError
                                    ? 'border-red-500 focus:ring-red-500 text-red-600'
                                    : 'border-gray-300 focus:ring-blue-500'
                            }`}
                        />
                        {fileNameError && (
                            <p className="text-red-500 text-xs mt-1">{fileNameError}</p>
                        )}
                        {!fileNameError && (
                            <p className="text-gray-500 text-xs mt-1">
                                Only alphanumeric characters (a-z, A-Z, 0-9)
                            </p>
                        )}
                    </div>

                    {/* Board Size X */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Board Size X (Width)
                        </label>
                        <input
                            type="number"
                            value={width}
                            onChange={handleWidthChange}
                            min={X_MIN_DIMENSION}
                            max={X_MAX_DIMENSION}
                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                widthError
                                    ? 'border-red-500 focus:ring-red-500 text-red-600'
                                    : 'border-gray-300 focus:ring-blue-500'
                            }`}
                        />
                        {widthError && (
                            <p className="text-red-500 text-xs mt-1">{widthError}</p>
                        )}
                        {!widthError && (
                            <p className="text-gray-500 text-xs mt-1">
                                Range: {X_MIN_DIMENSION} - {X_MAX_DIMENSION}
                            </p>
                        )}
                    </div>

                    {/* Board Size Y */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Board Size Y (Height)
                        </label>
                        <input
                            type="number"
                            value={height}
                            onChange={handleHeightChange}
                            min={Y_MIN_DIMENSION}
                            max={Y_MAX_DIMENSION}
                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                heightError
                                    ? 'border-red-500 focus:ring-red-500 text-red-600'
                                    : 'border-gray-300 focus:ring-blue-500'
                            }`}
                        />
                        {heightError && (
                            <p className="text-red-500 text-xs mt-1">{heightError}</p>
                        )}
                        {!heightError && (
                            <p className="text-gray-500 text-xs mt-1">
                                Range: {Y_MIN_DIMENSION} - {Y_MAX_DIMENSION}
                            </p>
                        )}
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
                                onChange={handlePathChange}
                                placeholder="/path/to/folder"
                                className={`flex-1 px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                    pathError
                                        ? 'border-red-500 focus:ring-red-500 text-red-600'
                                        : 'border-gray-300 focus:ring-blue-500'
                                }`}
                            />
                            <button
                                onClick={handleBrowse}
                                className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
                                title="Browse for folder"
                            >
                                📁
                            </button>
                        </div>
                        {pathError && (
                            <p className="text-red-500 text-xs mt-1">{pathError}</p>
                        )}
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