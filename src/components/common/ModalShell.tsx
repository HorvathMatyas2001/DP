import {type ReactNode} from 'react';

interface ModalShellProps {
    title: ReactNode;
    children: ReactNode;
    actions?: ReactNode;
    backdropClassName?: string;
    panelClassName?: string;
    titleClassName?: string;
    contentClassName?: string;
    actionsClassName?: string;
}

const ModalShell = ({
                        title,
                        children,
                        actions,
                        backdropClassName = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50',
                        panelClassName = 'bg-white rounded-xl p-6 w-full max-w-sm shadow-2xl',
                        titleClassName = 'text-xl font-bold mb-4',
                        contentClassName = 'space-y-4',
                        actionsClassName = '',
                    }: ModalShellProps) => {
    return (
        <div className={backdropClassName}>
            <div className={panelClassName}>
                <h2 className={titleClassName}>{title}</h2>
                <div className={contentClassName}>{children}</div>
                {actions && <div className={actionsClassName}>{actions}</div>}
            </div>
        </div>
    );
};

export default ModalShell;