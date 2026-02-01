import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';

interface SaveAsDialogProps {
    initialFileName: string;
    onClose: () => void;
    onSaveAs: (fileName: string, fullPath: string) => void;
}

const SaveAsDialog = ({ initialFileName, onClose, onSaveAs }: SaveAsDialogProps) => {
    const [fileName, setFileName] = useState(initialFileName);
    const [path, setPath] = useState('');

    const [fileNameError, setFileNameError] = useState('');
    const [pathError, setPathError] = useState('');

    const validateFileName = (name: string) => {
        if (!name.trim()) {
            setFileNameError('File name is required');
            return false;
        }
        if (!/^[a-zA-Z0-9]+$/.test(name)) {
            setFileNameError('Only alphanumeric characters allowed');
            return false;
        }
        setFileNameError('');
        return true;
    };

    const validatePath = (p: string) => {
        if (!p.trim()) {
            setPathError('Save location is required');
            return false;
        }
        setPathError('');
        return true;
    };

    const handleBrowse = async () => {
        const selected = await open({
            directory: true,
            multiple: false,
            title: 'Select Save Location',
        });

        if (selected && typeof selected === 'string') {
            setPath(selected);
            validatePath(selected);
        }
    };

    const handleSave = () => {
        const validName = validateFileName(fileName);
        const validPath = validatePath(path);

        if (!validName || !validPath) return;

        const fullPath =
            path.endsWith('/') || path.endsWith('\\')
                ? `${path}${fileName}.json`
                : `${path}/${fileName}.json`;

        onSaveAs(fileName, fullPath);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 w-[480px]">
                <h2 className="text-2xl font-bold mb-4 text-gray-800">Save As</h2>

                <div className="space-y-4">
                    {/* File name */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            File Name
                        </label>
                        <input
                            value={fileName}
                            onChange={(e) => {
                                setFileName(e.target.value);
                                validateFileName(e.target.value);
                            }}
                            className="w-full px-3 py-2 border rounded-lg"
                        />
                        {fileNameError && (
                            <p className="text-red-500 text-xs">{fileNameError}</p>
                        )}
                    </div>

                    {/* Path */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Save Location
                        </label>
                        <div className="flex gap-2">
                            <input
                                value={path}
                                onChange={(e) => {
                                    setPath(e.target.value);
                                    validatePath(e.target.value);
                                }}
                                className="flex-1 px-3 py-2 border rounded-lg"
                            />
                            <button
                                onClick={handleBrowse}
                                className="px-4 py-2 bg-gray-500 text-white rounded-lg"
                            >
                                📁
                            </button>
                        </div>
                        {pathError && (
                            <p className="text-red-500 text-xs">{pathError}</p>
                        )}
                    </div>
                </div>

                <div className="flex gap-3 mt-6">
                    <button
                        onClick={handleSave}
                        className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg"
                    >
                        Save
                    </button>
                    <button
                        onClick={onClose}
                        className="flex-1 px-4 py-2 bg-gray-300 rounded-lg"
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

export default SaveAsDialog;
