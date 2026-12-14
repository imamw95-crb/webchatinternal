export default function Checkbox({ className = '', ...props }) {
    return (
        <input
            {...props}
            type="checkbox"
            className={
                'h-4 w-4 rounded border-slate-300 text-brand-600 shadow-sm transition-colors focus:ring-2 focus:ring-brand-500 focus:ring-offset-0 ' +
                'dark:border-slate-600 dark:bg-slate-800 dark:focus:ring-offset-slate-900 ' +
                className
            }
        />
    );
}
