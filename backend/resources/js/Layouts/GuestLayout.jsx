import ApplicationLogo from '@/Components/ApplicationLogo';
import { Link } from '@inertiajs/react';

export default function GuestLayout({ children }) {
    return (
        <div className="flex min-h-screen min-h-screen-fix flex-col items-center bg-slate-100 dark:bg-slate-900 pt-6 sm:justify-center sm:pt-0">
            <div>
                <Link href="/">
                    <ApplicationLogo className="h-20 w-20 fill-current text-slate-500 dark:text-slate-400" />
                </Link>
            </div>

            <div className="mt-6 w-full overflow-hidden bg-white dark:bg-slate-900 px-6 py-4 shadow-md sm:max-w-md sm:rounded-lg">
                {children}
            </div>
        </div>
    );
}
