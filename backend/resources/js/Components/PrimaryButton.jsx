export default function PrimaryButton({
    className = '',
    disabled,
    children,
    ...props
}) {
    return (
        <button
            {...props}
            className={
                `inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm ` +
                `transition-all duration-200 hover:bg-brand-700 hover:shadow-glow ` +
                `focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 active:scale-[0.98] ` +
                `disabled:cursor-not-allowed disabled:opacity-60 dark:focus:ring-offset-slate-900 ` +
                className
            }
            disabled={disabled}
        >
            {children}
        </button>
    );
}
