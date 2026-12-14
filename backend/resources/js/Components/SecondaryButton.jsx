export default function SecondaryButton({
    type = 'button',
    className = '',
    disabled,
    children,
    ...props
}) {
    return (
        <button
            {...props}
            type={type}
            className={
                `inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm ` +
                `transition-colors duration-200 hover:bg-slate-50 ` +
                `focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 ` +
                `disabled:cursor-not-allowed disabled:opacity-60 ` +
                `dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:ring-offset-slate-900 ` +
                className
            }
            disabled={disabled}
        >
            {children}
        </button>
    );
}
