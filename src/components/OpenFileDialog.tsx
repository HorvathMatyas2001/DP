import { open } from '@tauri-apps/plugin-dialog';

interface OpenFileDialogProps {
    onClose: () => void;
    onOpen: (filePath: string) => void; // Simplified: only takes the path
}

const OpenFileDialog = ({ onClose, onOpen }: OpenFileDialogProps) => {
    const handleBrowse = async () => {
        const selected = await open({
            multiple: false,
            title: 'Open File',
            filters: [{ name: 'JSON Files', extensions: ['json'] }]
        });

        if (selected && typeof selected === 'string') {
            onOpen(selected); // Pass the path back to TileGridCanvas
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl p-6 w-96 shadow-2xl">
                <h2 className="text-xl font-bold mb-4">Open Project</h2>
                <div className="space-y-4">
                    <button
                        onClick={handleBrowse}
                        className="w-full px-4 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium flex items-center justify-center gap-2"
                    >
                        📁 Browse for File
                    </button>
                    <button
                        onClick={onClose}
                        className="w-full px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium"
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

export default OpenFileDialog;