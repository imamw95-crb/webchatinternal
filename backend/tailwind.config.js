import defaultTheme from 'tailwindcss/defaultTheme';
import forms from '@tailwindcss/forms';

/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './vendor/laravel/framework/src/Illuminate/Pagination/resources/views/*.blade.php',
        './storage/framework/views/*.php',
        './resources/views/**/*.blade.php',
        './resources/js/**/*.jsx',
    ],

    darkMode: 'class',

    theme: {
        extend: {
            fontFamily: {
                sans: ['Figtree', ...defaultTheme.fontFamily.sans],
            },
            colors: {
                brand: {
                    50: '#eff6ff',
                    100: '#dbeafe',
                    200: '#bfdbfe',
                    300: '#93c5fd',
                    400: '#60a5fa',
                    500: '#3b82f6',
                    600: '#2563eb',
                    700: '#1d4ed8',
                    800: '#1e40af',
                    900: '#1e3a8a',
                    950: '#172554',
                },
                wa: {
                    teal: '#075E54',
                    green: '#25D366',
                    'green-dark': '#128C7E',
                    'green-light': '#D9FDD3',
                    bg: '#ECE5DD',
                    'bg-dark': '#111B21',
                    header: '#075E54',
                    gray: '#667781',
                    border: '#E9EDEF',
                    input: '#F0F2F5',
                    bubble: '#D9FDD3',
                    'bubble-other': '#FFFFFF',
                },
            },
            boxShadow: {
                soft: '0 1px 2px rgba(15, 23, 42, 0.06), 0 12px 32px -16px rgba(15, 23, 42, 0.25)',
                glow: '0 0 0 1px rgba(37, 99, 235, 0.18), 0 12px 30px -12px rgba(37, 99, 235, 0.45)',
            },
            borderRadius: {
                '4xl': '2rem',
            },
            keyframes: {
                'fade-up': {
                    '0%': { opacity: '0', transform: 'translateY(6px)' },
                    '100%': { opacity: '1', transform: 'translateY(0)' },
                },
                float: {
                    '0%, 100%': { transform: 'translateY(0px)' },
                    '50%': { transform: 'translateY(-10px)' },
                },
            },
            animation: {
                'fade-up': 'fade-up 0.25s ease-out both',
                float: 'float 4s ease-in-out infinite',
            },
        },
    },

    plugins: [forms],
};
