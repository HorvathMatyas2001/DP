import {save} from '@tauri-apps/plugin-dialog';
import ModalShell from './common/ModalShell';

interface SaveAsDialogProps {
    initialFileName: string;
    onClose: () => void;
    onSaveAs: (fullPath: string) => void; // Simplified: just takes the final path
}

const SaveAsDialog = ({initialFileName, onClose, onSaveAs}: SaveAsDialogProps) => {
    const handleSaveBrowse = async () => {
        const selected = await save({
            title: 'Save Project As',
            defaultPath: `${initialFileName}.json`,
            filters: [{name: 'JSON Files', extensions: ['json']}]
        });

        if (selected && typeof selected === 'string') {
            onSaveAs(selected);
        }
    };

    return (
        <ModalShell
            title="Save Project"
            backdropClassName="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
        >
            <button
                onClick={handleSaveBrowse}
                className="w-full px-4 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium flex items-center justify-center gap-2"
            >
                💾 Choose Location & Save
            </button>
            <button
                onClick={onClose}
                className="w-full px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium"
            >
                Cancel
            </button>
        </ModalShell>
    );
};

export default SaveAsDialog;