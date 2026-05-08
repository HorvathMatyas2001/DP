import {useRef} from 'react';
import {SchemeTab} from '../hooks/useSchemes';
import {AppMode} from '../types';

interface SchemeTabsProps {
    tabs: SchemeTab[];
    activeTabId: string | null;
    onSelectTab: (id: string) => void;
    onCloseTab: (id: string) => void;
    onNewScheme: () => void;
    appMode?: AppMode;
}

const SchemeTabs = ({tabs = [], activeTabId, onSelectTab, onCloseTab, onNewScheme, appMode}: SchemeTabsProps) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    if (!tabs || tabs.length === 0) return null;

    // Determine how much space each tab can get.
    // With many tabs we compress: hide name at ≤160px/tab, show icon-only at ≤80px/tab.
    // We calculate a "budget" per tab based on approximate container width.
    // In practice Tailwind handles most of this via min-w / max-w + truncate.

    const handleClose = (e: React.MouseEvent, tab: SchemeTab) => {
        e.stopPropagation();
        e.preventDefault();
        if (tab.isDirty) {
            const confirmed = window.confirm(
                `"${tab.name || 'Untitled'}" has unsaved changes. Close anyway?`
            );
            if (!confirmed) return;
        }
        onCloseTab(tab.id);
    };

    return (
        <div className="flex items-stretch bg-gray-50 border-b border-gray-200 flex-shrink-0 overflow-hidden">
            {/* Scrollable tab list */}
            <div
                ref={scrollRef}
                className="flex items-end flex-1 overflow-x-auto gap-0 px-2 pt-1"
                style={{scrollbarWidth: 'none'}}
            >
                {tabs.map(tab => {
                    const isActive = tab.id === activeTabId;
                    const isSimulating = isActive && appMode === 'simulation';

                    return (
                        <div
                            key={tab.id}
                            role="tab"
                            aria-selected={isActive}
                            title={tab.name || 'Untitled'}
                            onClick={() => onSelectTab(tab.id)}
                            className={`
                                group relative flex items-center gap-1 cursor-pointer
                                text-xs font-medium whitespace-nowrap select-none
                                rounded-t-md border border-b-0 transition-all duration-100
                                flex-shrink min-w-0
                                ${isActive
                                ? 'bg-white text-gray-800 border-gray-200 shadow-sm z-10 -mb-px px-3 py-1.5'
                                : 'bg-transparent text-gray-500 border-transparent hover:bg-white/70 hover:text-gray-700 px-2 py-1.5'}
                            `}
                            style={{maxWidth: 180, minWidth: 32}}
                        >
                            {/* Status dot */}
                            {isSimulating ? (
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500 flex-shrink-0 animate-pulse" />
                            ) : tab.isDirty ? (
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                            ) : null}

                            {/* Name — truncates and eventually disappears */}
                            <span className="truncate flex-1 min-w-0 leading-none" style={{maxWidth: 120}}>
                                {tab.name || 'Untitled'}
                            </span>

                            {/* Close × */}
                            <button
                                className={`
                                    flex-shrink-0 w-3.5 h-3.5 flex items-center justify-center rounded
                                    transition-colors ml-0.5
                                    ${isActive
                                    ? 'text-gray-400 hover:bg-gray-200 hover:text-gray-700'
                                    : 'text-transparent group-hover:text-gray-400 hover:!text-gray-600 hover:bg-gray-200'}
                                `}
                                title="Close"
                                onClick={e => handleClose(e, tab)}
                            >
                                <svg width="7" height="7" viewBox="0 0 8 8" fill="none">
                                    <path d="M1 1L7 7M7 1L1 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                                </svg>
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* New tab + button — pinned to the right, never scrolls away */}
            <button
                onClick={onNewScheme}
                className="flex-shrink-0 flex items-center justify-center w-7 h-7 self-center mr-1 rounded text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition-colors"
                title="New scheme"
            >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M5 1V9M1 5H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
            </button>
        </div>
    );
};

export default SchemeTabs;