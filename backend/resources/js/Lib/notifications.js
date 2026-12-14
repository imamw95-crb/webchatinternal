/**
 * Notifikasi helper — pakai Capacitor Local Notifications di native Android,
 * fallback ke Web Notification API di browser.
 */

let CapacitorPush = null;
let isNative = false;

// Inisialisasi — panggil sekali di awal
let initPromise = null;
function ensureInit() {
    if (!initPromise) {
        initPromise = (async () => {
            try {
                const { Capacitor } = await import('@capacitor/core');
                isNative = Capacitor.isNativePlatform();
                if (isNative) {
                    const mod = await import('@capacitor/local-notifications');
                    CapacitorPush = mod.LocalNotifications;
                }
            } catch (_) {
                isNative = false;
            }
        })();
    }
    return initPromise;
}

// Jalankan init segera
ensureInit();

/**
 * Request izin notifikasi
 */
export async function requestPermission() {
    await ensureInit();

    if (isNative && CapacitorPush) {
        try {
            const perm = await CapacitorPush.requestPermissions();
            return perm.display === 'granted';
        } catch (_) {
            return false;
        }
    }

    // Web Notification API
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const result = await Notification.requestPermission();
    return result === 'granted';
}

/**
 * Tampilkan notifikasi
 * @param {string} title
 * @param {string} body
 * @param {object} [opts]
 * @param {string} [opts.icon]
 * @param {number} [opts.id]     - unique ID (untuk native)
 */
export async function showNotification(title, body, opts = {}) {
    await ensureInit();

    const icon = opts.icon || '/icons/icon.svg?v=2';
    const id = opts.id || Date.now();

    if (isNative && CapacitorPush) {
        try {
            await CapacitorPush.schedule({
                notifications: [
                    {
                        id,
                        title,
                        body,
                        smallIcon: 'ic_stat_icon',
                        iconColor: '#2563eb',
                        sound: 'default',
                        actionTypeId: '',
                        extra: {},
                    },
                ],
            });
            return;
        } catch (_) {
            // fallback ke Web Notification
        }
    }

    // Browser fallback
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const options = {
        body,
        icon,
        badge: '/icons/icon-192x192.png?v=2',
        tag: opts.tag || 'chat-message',
        renotify: true,
        data: { url: opts.url || '/chat' },
    };

    try {
        // Service worker notification (lebih stabil di Android Chrome & tetap muncul saat tab background)
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            if (registration?.showNotification) {
                await registration.showNotification(title, options);
                return;
            }
        }
        new Notification(title, options);
    } catch (_) {
        // silent
    }
}

/**
 * Status izin notifikasi saat ini: 'granted' | 'denied' | 'default' | 'unsupported'
 */
export function getPermissionState() {
    if (!('Notification' in window)) return 'unsupported';
    return Notification.permission;
}

/**
 * Badge angka di ikon aplikasi (PWA)
 */
export function setAppBadge(count) {
    try {
        if (count > 0 && typeof navigator.setAppBadge === 'function') {
            navigator.setAppBadge(count);
        } else if (typeof navigator.clearAppBadge === 'function') {
            navigator.clearAppBadge();
        }
    } catch (_) {
        // tidak didukung
    }
}
