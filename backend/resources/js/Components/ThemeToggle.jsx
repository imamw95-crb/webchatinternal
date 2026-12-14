import { useEffect, useState } from 'react';

function SunIcon(props) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" {...props}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
    );
}

function MoonIcon(props) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" {...props}>
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
    );
}

const listeners = new Set();
let current = null;

function readTheme() {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
}

function applyTheme(dark) {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', dark);
    try {
        localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch (_) { /* storage tidak tersedia */ }
    current = dark;
    listeners.forEach((notify) => notify(dark));
}

export default function ThemeToggle({ className = '', variant = 'onDark' }) {
    const [isDark, setIsDark] = useState(() => (current === null ? readTheme() : current));

    useEffect(() => {
        const sync = (value) => setIsDark(value);
        listeners.add(sync);
        setIsDark(current === null ? readTheme() : current);

        const onStorage = (event) => {
            if (event.key !== 'theme') return;
            const next = event.newValue === 'dark';
            if (next !== readTheme()) {
                document.documentElement.classList.toggle('dark', next);
                current = next;
                listeners.forEach((notify) => notify(next));
            }
        };
        window.addEventListener('storage', onStorage);

        return () => {
            listeners.delete(sync);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    const toneClass = variant === 'surface'
        ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
        : 'border-white/25 bg-white/10 text-current hover:bg-white/20 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-700';

    return (
        <button
            type="button"
            onClick={() => applyTheme(!isDark)}
            title={isDark ? 'Mode terang' : 'Mode gelap'}
            aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur transition-all duration-200 active:scale-95 ${toneClass} ${className}`}
        >
            {isDark ? <SunIcon className="h-[18px] w-[18px]" /> : <MoonIcon className="h-[18px] w-[18px]" />}
        </button>
    );
}
