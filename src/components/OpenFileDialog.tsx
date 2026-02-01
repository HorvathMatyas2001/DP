import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { readTextFile } from '@tauri-apps/plugin-fs';

interface OpenFileDialogProps {
    onClose: () => void;
    onOpen: (fileName: string, width: number, height: number, filePath: string, boardData: any) => void;
}

const OpenFileDialog = ({ onClose, onOpen }: OpenFileDialogProps) => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleBrowse = async () => {
        try {
            setLoading(true);
            setError('');

            const selected = await open({
                multiple: false,
                title: 'Open File',
                filters: [{
                    name: 'JSON Files',
                    extensions: ['json']
                }]
            });

            if (!selected || typeof selected !== 'string') {
                setLoading(false);
                return;
            }

            // Read the file
            const fileContent = await readTextFile(selected);
            const boardData = JSON.parse(fileContent);

            // Validate the board data
            if (!boardData.Board || !Array.isArray(boardData.Board)) {
                setError('Invalid file format: Board data not found');
                setLoading(false);
                return;
            }

            // Get dimensions
            const height = boardData.Board.length;
            const width = boardData.Board[0]?.length || 0;

            if (height === 0 || width === 0) {
                setError('Invalid file: Empty board');
                setLoading(false);
                return;
            }

            // Extract file name from path
            const pathParts = selected.split(/[\\/]/);
            const fileNameWithExt = pathParts[pathParts.length - 1];
            const fileName = fileNameWithExt.replace('.json', '');

            console.log('Loaded file:', { fileName, width, height, path: selected });

            onOpen(fileName, width, height, selected, boardData);
            onClose();
        } catch (err) {
            console.error('Error opening file:', err);
            setError('Failed to open file: ' + err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 w-96">
                <h2 className="text-2xl font-bold mb-4 text-gray-800">Open File</h2>

                {error && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                        {error}
                    </div>
                )}

                <div className="space-y-4">
                    <p className="text-gray-600 text-sm">
                        Select a JSON file to open
                    </p>

                    <button
                        onClick={handleBrowse}
                        disabled={loading}
                        className="w-full px-4 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium flex items-center justify-center gap-2"
                    >
                        {loading ? (
                            <>
                                <span className="animate-spin">⏳</span>
                                Loading...
                            </>
                        ) : (
                            <>
                                📁 Browse for File
                            </>
                        )}
                    </button>
                </div>

                <div className="flex gap-3 mt-6">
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

export default OpenFileDialog;