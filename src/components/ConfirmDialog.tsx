import ModalShell from './common/ModalShell';

interface ConfirmDialogProps {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
}

const ConfirmDialog = ({
                           title,
                           message,
                           confirmLabel = 'Close anyway',
                           cancelLabel = 'Cancel',
                           onConfirm,
                           onCancel,
                       }: ConfirmDialogProps) => {
    return (
        <ModalShell
            title={title}
            backdropClassName="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            panelClassName="bg-white rounded-xl p-6 w-full max-w-sm shadow-2xl"
            titleClassName="text-lg font-semibold mb-3 text-gray-800"
            actionsClassName="flex gap-3 mt-5"
            actions={
                <>
                    <button
                        onClick={onConfirm}
                        className="flex-1 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors font-medium text-sm"
                    >
                        {confirmLabel}
                    </button>
                    <button
                        onClick={onCancel}
                        className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium text-sm"
                    >
                        {cancelLabel}
                    </button>
                </>
            }
        >
            <p className="text-sm text-gray-600">{message}</p>
        </ModalShell>
    );
};

export default ConfirmDialog;