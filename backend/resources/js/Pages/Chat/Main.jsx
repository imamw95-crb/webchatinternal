import { Head, Link, useForm, usePage, router } from '@inertiajs/react';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import axios from 'axios';
import ThemeToggle from '../../Components/ThemeToggle';
import { showNotification, requestPermission, getPermissionState, setAppBadge } from '../../Lib/notifications';

export default function ChatMain({ conversations, activeConversation, messages: initialMessages }) {
    const { auth } = usePage().props;
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [users, setUsers] = useState([]);
    const [mobileView, setMobileView] = useState(activeConversation ? 'chat' : 'list');
    const menuRef = useRef(null);
    const { data, setData, post, processing } = useForm({
        tipe: 'personal',
        nama_grup: '',
        members: [],
    });

    // Chat state
    const conv = activeConversation;
    const convRef = useRef(conv);
    convRef.current = conv;
    const initialMsgs = initialMessages;
    const [messages, setMessages] = useState(initialMsgs?.data || []);
    const [convList, setConvList] = useState(conversations);
    const convListRef = useRef(convList);
    convListRef.current = convList;
    const [pagination, setPagination] = useState(initialMsgs || { data: [] });
    const [loading, setLoading] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(null);
    const [filePreview, setFilePreview] = useState(null);
    const [selectedFile, setSelectedFile] = useState(null);
    const [lightbox, setLightbox] = useState(null);
    const [msgText, setMsgText] = useState('');
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);

    // Pencarian, reply, typing, presence, dan kelola grup
    const [searchQuery, setSearchQuery] = useState('');
    const [messageResults, setMessageResults] = useState([]);
    const [searchingMessages, setSearchingMessages] = useState(false);
    const [replyTo, setReplyTo] = useState(null);
    const [typingUsers, setTypingUsers] = useState([]);
    const [onlineIds, setOnlineIds] = useState([]);
    const [notifState, setNotifState] = useState('default');
    const [toasts, setToasts] = useState([]);
    const toastTimers = useRef({});
    const [convMenuOpen, setConvMenuOpen] = useState(null);
    const [groupMenuOpen, setGroupMenuOpen] = useState(false);
    const [showGroupModal, setShowGroupModal] = useState(false);
    const [groupNameInput, setGroupNameInput] = useState('');
    const [groupMembers, setGroupMembers] = useState([]);
    const [newMemberIds, setNewMemberIds] = useState([]);
    const [groupBusy, setGroupBusy] = useState(false);
    const typingTimers = useRef({});
    const typingResetTimer = useRef(null);
    const lastTypingSent = useRef(0);

    const otherMembers = conv?.members?.filter((m) => m.id !== auth.user.id) || [];
    const conversationName = conv?.tipe === 'grup'
        ? conv.nama_grup
        : otherMembers.map((m) => m.name).join(', ');

    const isUserOnline = useCallback((member) => {
        if (!member) return false;
        if (onlineIds.includes(member.id)) return true;
        return Boolean(member.last_seen_at) && (Date.now() - new Date(member.last_seen_at).getTime()) < 120000;
    }, [onlineIds]);

    // Filter daftar chat berdasarkan kata kunci
    const filteredConvList = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return convList;

        return convList.filter((c) => {
            const name = (c.tipe === 'grup'
                ? (c.nama_grup || '')
                : (c.members || []).filter((m) => m.id !== auth.user.id).map((m) => m.name).join(', ')).toLowerCase();
            const last = (c.last_message?.isi_pesan || c.last_message?.file_name || '').toLowerCase();
            return name.includes(q) || last.includes(q);
        });
    }, [convList, searchQuery, auth.user.id]);

    // Cari isi pesan (server-side, debounce)
    useEffect(() => {
        const q = searchQuery.trim();
        if (q.length < 2) {
            setMessageResults([]);
            setSearchingMessages(false);
            return;
        }

        setSearchingMessages(true);
        const timer = setTimeout(() => {
            axios.get('/chat/search/messages', { params: { q } })
                .then((res) => setMessageResults(res.data.data || []))
                .catch(() => setMessageResults([]))
                .finally(() => setSearchingMessages(false));
        }, 400);

        return () => clearTimeout(timer);
    }, [searchQuery]);

    const openGroupModal = () => {
        if (!conv) return;
        setGroupNameInput(conv.nama_grup || '');
        setGroupMembers(conv.members || []);
        setNewMemberIds([]);
        setShowGroupModal(true);
    };

    const saveGroupName = async () => {
        if (!conv || !groupNameInput.trim()) return;
        setGroupBusy(true);
        try {
            await axios.patch('/chat/' + conv.id + '/group', { nama_grup: groupNameInput.trim() });
            router.reload({ only: ['activeConversation', 'conversations'] });
        } catch (e) {
            alert(e.response?.data?.message || 'Gagal mengganti nama grup.');
        } finally {
            setGroupBusy(false);
        }
    };

    const addGroupMembers = async () => {
        if (!conv || newMemberIds.length === 0) return;
        setGroupBusy(true);
        try {
            await axios.post('/chat/' + conv.id + '/members', { members: newMemberIds });
            const added = users
                .filter((user) => newMemberIds.includes(user.id))
                .map((user) => ({ id: user.id, name: user.name, username: user.username }));
            setGroupMembers((prev) => [...prev, ...added.filter((item) => !prev.some((m) => m.id === item.id))]);
            setNewMemberIds([]);
            router.reload({ only: ['activeConversation', 'conversations'] });
        } catch (e) {
            alert(e.response?.data?.message || 'Gagal menambah anggota.');
        } finally {
            setGroupBusy(false);
        }
    };

    const removeGroupMember = async (userId) => {
        if (!conv) return;
        if (!confirm('Keluarkan anggota ini dari grup?')) return;
        setGroupBusy(true);
        try {
            await axios.delete('/chat/' + conv.id + '/members/' + userId);
            setGroupMembers((prev) => prev.filter((m) => m.id !== userId));
            router.reload({ only: ['activeConversation', 'conversations'] });
        } catch (e) {
            alert(e.response?.data?.message || 'Gagal mengeluarkan anggota.');
        } finally {
            setGroupBusy(false);
        }
    };

    const deleteConversation = async (target) => {
        if (!target) return;
        const label = target.tipe === 'grup' ? 'Keluar dari grup ini?' : 'Hapus percakapan ini?';
        if (!confirm(label)) return;
        try {
            await axios.delete('/chat/' + target.id);
            setConvMenuOpen(null);
            if (convRef.current?.id === target.id) {
                router.get('/chat');
            } else {
                setConvList((prev) => prev.filter((c) => c.id !== target.id));
            }
        } catch (e) {
            alert(e.response?.data?.message || 'Gagal menghapus percakapan.');
        }
    };

    const deleteMessage = async (msg) => {
        if (!confirm('Hapus pesan ini?')) return;
        try {
            await axios.delete('/chat/messages/' + msg.id);
            setMessages((prev) => prev.map((item) => item.id === msg.id
                ? { ...item, deleted_at: true, isi_pesan: null, file_path: null, file_type: null, file_name: null, file_size: null }
                : item));
        } catch (e) {
            alert(e.response?.data?.message || 'Gagal menghapus pesan.');
        }
    };

    const sendTyping = useCallback((typing) => {
        const current = convRef.current;
        if (!current) return;
        axios.post('/chat/' + current.id + '/typing', { typing }).catch(() => {});
    }, []);

    const handleTypingActivity = useCallback(() => {
        const now = Date.now();
        if (now - lastTypingSent.current > 2500) {
            lastTypingSent.current = now;
            sendTyping(true);
        }
        clearTimeout(typingResetTimer.current);
        typingResetTimer.current = setTimeout(() => {
            lastTypingSent.current = 0;
            sendTyping(false);
        }, 3000);
    }, [sendTyping]);

    // Close menu on click outside
    useEffect(() => {
        const handleClick = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false); };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    useEffect(() => {
        axios.get('/users').then((res) => setUsers(res.data));
    }, []);

    const handleLogout = () => {
        router.post(route('logout'));
    };

    // Status izin notifikasi browser
    useEffect(() => {
        setNotifState(getPermissionState());
    }, []);

    const enableNotifications = async () => {
        const granted = await requestPermission();
        setNotifState(getPermissionState());
        if (granted) {
            notify('Notifikasi aktif', 'Anda akan menerima pemberitahuan pesan baru.');
        } else {
            alert('Izin notifikasi ditolak. Aktifkan melalui pengaturan situs di browser Anda.');
        }
    };

    // Popup notifikasi dalam aplikasi (toast di samping)
    const dismissToast = useCallback((conversationId) => {
        setToasts((prev) => prev.filter((item) => item.conversationId !== conversationId));
        clearTimeout(toastTimers.current[conversationId]);
    }, []);

    const pushToast = useCallback((toast) => {
        setToasts((prev) => {
            const exists = prev.some((item) => item.conversationId === toast.conversationId);
            const next = exists
                ? prev.map((item) => (item.conversationId === toast.conversationId ? { ...toast } : item))
                : [toast, ...prev];
            return next.slice(0, 3);
        });

        clearTimeout(toastTimers.current[toast.conversationId]);
        toastTimers.current[toast.conversationId] = setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.conversationId !== toast.conversationId));
        }, 6000);
    }, []);

    useEffect(() => () => {
        Object.values(toastTimers.current).forEach((timer) => clearTimeout(timer));
    }, []);

    // Clear selected file + preview, releasing the object URL to avoid leaks
    const clearFileSelection = useCallback(() => {
        setFilePreview((prev) => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return null;
        });
        setSelectedFile(null);
    }, []);

    // Sync messages & conversations when activeConversation changes
    useEffect(() => {
        setMessages(initialMsgs?.data || []);
        setPagination(initialMsgs || { data: [] });
        setConvList(conversations);
        prevLen.current = 0;
        if (activeConversation) setMobileView('chat');
    }, [activeConversation, initialMsgs, conversations]);

    const toggleMember = (userId) => {
        const current = data.members;
        if (current.includes(userId)) {
            setData('members', current.filter((id) => id !== userId));
        } else {
            setData('members', [...current, userId]);
        }
    };

    const createConversation = (e) => {
        e.preventDefault();
        post(route('chat.create'), {
            onSuccess: () => setShowCreateModal(false),
        });
    };

    // === Chat Functions ===
    const playNotificationSound = useCallback(() => {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 800;
            osc.type = 'sine';
            gain.gain.setValueAtTime(0.3, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.2);
        } catch (e) { /* audio not supported */ }
    }, []);

    // Notifikasi
    const notify = useCallback(async (title, body) => {
        try {
            await showNotification(title, body, { id: Date.now() });
        } catch (_) {}
    }, []);

    // Echo real-time — listen on active conversation channel
    useEffect(() => {
        if (typeof window.initializeEcho === 'function') window.initializeEcho();
        if (typeof window.Echo !== 'undefined' && conv) {
            const channel = window.Echo.private(`conversation.${conv.id}`);
            channel.listen('.message.sent', (e) => {
                setMessages((prev) => [...prev, e]);

                // Tandai belum dibaca di baris percakapan aktif (badge merah tetap tampil)
                setConvList((prev) => {
                    const updated = prev.map((c) => {
                        if (c.id === e.conversation_id) {
                            return {
                                ...c,
                                last_message: {
                                    id: e.id,
                                    conversation_id: e.conversation_id,
                                    sender_id: e.sender_id,
                                    tipe_pesan: e.tipe_pesan,
                                    isi_pesan: e.isi_pesan,
                                    file_name: e.file_name,
                                    created_at: e.created_at,
                                },
                                unread_count: (c.unread_count || 0) + 1,
                            };
                        }
                        return c;
                    });
                    updated.sort((a, b) => {
                        const aTime = a.last_message?.created_at || a.created_at;
                        const bTime = b.last_message?.created_at || b.created_at;
                        return new Date(bTime) - new Date(aTime);
                    });
                    return [...updated];
                });

                if (e.sender_id !== auth.user.id) {
                    playNotificationSound();
                    const senderName = e.sender?.name || 'Seseorang';
                    const preview = e.tipe_pesan === 'file' ? '📎 ' + (e.file_name || 'File') : e.isi_pesan;

                    pushToast({
                        conversationId: e.conversation_id,
                        sender: senderName,
                        body: preview || 'Pesan baru',
                    });
                    notify(senderName, preview);
                }
            });

            channel.listen('.user.typing', (e) => {
                if (!e || e.user_id === auth.user?.id) return;
                const name = e.name || 'Seseorang';

                clearTimeout(typingTimers.current[e.user_id]);

                if (e.typing) {
                    setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
                    typingTimers.current[e.user_id] = setTimeout(() => {
                        setTypingUsers((prev) => prev.filter((item) => item !== name));
                    }, 4000);
                } else {
                    setTypingUsers((prev) => prev.filter((item) => item !== name));
                }
            });

            channel.listen('.message.deleted', (e) => {
                setMessages((prev) => prev.map((item) => item.id === e.id
                    ? { ...item, deleted_at: true, isi_pesan: null, file_path: null, file_type: null, file_name: null, file_size: null }
                    : item));
            });

            // Konfirmasi baca real-time: centang ✓ berubah jadi ✓✓
            channel.listen('.messages.read', (e) => {
                if (e.reader_id === auth.user?.id) return;
                setMessages((prev) => prev.map((item) => (
                    item.sender_id === auth.user.id && !item.read_at
                        ? { ...item, read_at: e.read_at }
                        : item
                )));
            });

            return () => {
                channel.stopListening('.message.sent');
                channel.stopListening('.user.typing');
                channel.stopListening('.message.deleted');
                channel.stopListening('.messages.read');
                setTypingUsers([]);
            };
        }
    }, [conv?.id, auth.user.id]);

    // Presence channel untuk status online real-time
    useEffect(() => {
        if (typeof window.initializeEcho === 'function') window.initializeEcho();
        if (typeof window.Echo === 'undefined' || !conv) return;

        const channelName = 'room.' + conv.id;
        const presence = window.Echo.join(channelName)
            .here((members) => setOnlineIds(members.map((member) => member.id)))
            .joining((member) => setOnlineIds((prev) => (prev.includes(member.id) ? prev : [...prev, member.id])))
            .leaving((member) => setOnlineIds((prev) => prev.filter((id) => id !== member.id)));

        return () => {
            window.Echo.leave(channelName);
            setOnlineIds([]);
        };
    }, [conv?.id]);

    // Reset status reply ketika pindah percakapan
    useEffect(() => {
        setReplyTo(null);
        setSearchQuery('');
        setMessageResults([]);
        setConvMenuOpen(null);
    }, [conv?.id]);

    // Echo real-time — listen on user's own channel for sidebar updates
    useEffect(() => {
        if (typeof window.initializeEcho === 'function') window.initializeEcho();
        if (typeof window.Echo !== 'undefined' && auth.user?.id) {
            const channel = window.Echo.private(`App.Models.User.${auth.user.id}`);
            channel.listen('.conversation.new.message', (e) => {
                const isActiveConv = convRef.current?.id === e.conversation_id;
                const known = convListRef.current.some((c) => c.id === e.conversation_id);

                setConvList((prev) => {
                    const updated = prev.map((c) => {
                        if (c.id === e.conversation_id) {
                            return {
                                ...c,
                                last_message: {
                                    id: e.id,
                                    conversation_id: e.conversation_id,
                                    sender_id: e.sender_id,
                                    tipe_pesan: e.tipe_pesan,
                                    isi_pesan: e.isi_pesan,
                                    file_name: e.file_name,
                                    created_at: e.created_at,
                                },
                                // Percakapan aktif: badge sudah ditambah oleh channel percakapan
                                unread_count: isActiveConv ? (c.unread_count || 0) : (c.unread_count || 0) + 1,
                            };
                        }
                        return c;
                    });
                    // Sort: most recent conversation first
                    updated.sort((a, b) => {
                        const aTime = a.last_message?.created_at || a.created_at;
                        const bTime = b.last_message?.created_at || b.created_at;
                        return new Date(bTime) - new Date(aTime);
                    });
                    return [...updated];
                });

                // Percakapan baru (belum ada di sidebar) → muat ulang daftar + badge
                if (!known) {
                    router.reload({ only: ['conversations'] });
                }

                // Notifikasi untuk pesan di percakapan lain (yang aktif sudah ditangani channel percakapan)
                if (!isActiveConv && e.sender_id !== auth.user.id) {
                    playNotificationSound();
                    const senderName = e.sender?.name || 'Seseorang';
                    const preview = e.tipe_pesan === 'file' ? '📎 ' + (e.file_name || 'File') : e.isi_pesan;

                    pushToast({
                        conversationId: e.conversation_id,
                        sender: senderName,
                        body: preview || 'Pesan baru',
                    });
                    notify(senderName, preview);
                }
            });
            return () => channel.stopListening('.conversation.new.message');
        }
    }, [auth.user?.id]);

    // Mark as read
    useEffect(() => {
        if (!conv) return;
        setConvList((prev) => prev.map((c) => (c.id === conv.id ? { ...c, unread_count: 0 } : c)));
        axios.post('/chat/' + conv.id + '/read');
    }, [conv?.id]);

    const markActiveRead = useCallback(() => {
        const current = convRef.current;
        if (!current) return;
        setConvList((prev) => prev.map((c) => (c.id === current.id ? { ...c, unread_count: 0 } : c)));
        axios.post('/chat/' + current.id + '/read').catch(() => {});
    }, []);

    const scrollToBottom = useCallback((instant = false) => {
        setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: instant ? 'auto' : 'smooth' });
        }, 50);
    }, []);

    // Scroll to bottom on initial load
    useEffect(() => { if (messages.length > 0) scrollToBottom(true); }, []);

    // Auto scroll when any new message arrives (sent or received)
    const prevLen = useRef(0);
    const skipAutoScroll = useRef(false);
    useEffect(() => {
        if (messages.length > prevLen.current && !skipAutoScroll.current) {
            scrollToBottom();
        }
        prevLen.current = messages.length;
        skipAutoScroll.current = false;
    }, [messages.length, scrollToBottom]);

    const loadMore = useCallback(async () => {
        if (!pagination.next_page_url || loading) return;
        setLoading(true);
        try {
            const res = await axios.get(pagination.next_page_url);
            setPagination(res.data);
            skipAutoScroll.current = true;
            setMessages((prev) => [...res.data.data, ...prev]);
        } finally { setLoading(false); }
    }, [pagination, loading]);

    useEffect(() => {
        const el = document.getElementById('messages-container');
        const handleScroll = () => {
            if (!el) return;
            if (el.scrollTop === 0 && pagination.next_page_url) loadMore();
        };
        el?.addEventListener('scroll', handleScroll);
        return () => el?.removeEventListener('scroll', handleScroll);
    }, [loadMore, pagination.next_page_url]);

    const handleFileSelect = (file) => {
        if (!file) return;
        const maxSize = 20 * 1024 * 1024;
        if (file.size > maxSize) { alert('Ukuran file maksimal 20MB'); return; }
        const allowedTypes = ['image/jpeg','image/png','image/jpg','image/gif','image/webp','image/bmp','application/pdf',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/msword','application/vnd.ms-excel','text/plain','text/csv'];
        if (file.type && !allowedTypes.includes(file.type) && !file.type.startsWith('image/')) {
            alert('Tipe file tidak didukung'); return;
        }
        setFilePreview({ name: file.name, size: (file.size / 1024 / 1024).toFixed(2) + ' MB',
            type: file.type, isImage: file.type.startsWith('image/'),
            url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null });
        setSelectedFile(file);
    };

    const sendMessage = async (e) => {
        e.preventDefault();
        if (!msgText && !selectedFile) return;

        // Minta izin notifikasi saat gesture pengguna (browser memblokir permintaan otomatis)
        if (notifState === 'default') {
            requestPermission().then(() => setNotifState(getPermissionState()));
        }

        const isTextOnly = msgText && !selectedFile;
        const tempId = 'temp-' + Date.now();

        const textVal = msgText;
        const fileToSend = selectedFile;
        const currentReply = replyTo;

        const optimisticMessage = {
            id: tempId, conversation_id: conv.id, sender_id: auth.user.id,
            tipe_pesan: fileToSend ? 'file' : 'text', isi_pesan: textVal,
            file_path: null, file_type: fileToSend?.type || null, file_name: fileToSend?.name || null,
            file_size: fileToSend?.size || null,
            reply_to_id: currentReply?.id ?? null,
            reply_to: currentReply ? {
                id: currentReply.id,
                tipe_pesan: currentReply.tipe_pesan,
                isi_pesan: currentReply.isi_pesan,
                file_name: currentReply.file_name,
                sender: { id: currentReply.sender?.id, name: currentReply.sender?.name },
            } : null,
            read_at: null, created_at: new Date().toISOString(),
            sender: { id: auth.user.id, name: auth.user.name, username: auth.user.username },
        };
        setMessages((prev) => [...prev, optimisticMessage]);
        setMsgText('');
        sendTyping(false);

        const sendUrl = '/chat/' + conv.id + '/send';
        try {
            let responseData;
            if (isTextOnly) {
                const res = await axios.post(sendUrl, { isi_pesan: textVal, reply_to_id: currentReply?.id ?? null });
                responseData = res.data;
            } else {
                const formData = new FormData();
                if (textVal) formData.append('isi_pesan', textVal);
                if (currentReply) formData.append('reply_to_id', currentReply.id);
                if (fileToSend) formData.append('file', fileToSend);
                const res = await axios.post(sendUrl, formData, {
                    onUploadProgress: (e) => {
                        if (e.lengthComputable) setUploadProgress(Math.round((e.loaded * 100) / e.total));
                    },
                });
                responseData = res.data;
            }
            if (responseData) {
                clearFileSelection();
                setReplyTo(null);
                markActiveRead();
                setMessages((prev) => prev.map((msg) => msg.id === tempId ? responseData : msg));
                // Update sidebar with sent message
                if (conv) {
                    setConvList((prev) => {
                        const updated = prev.map((c) => {
                            if (c.id === conv.id) {
                                return {
                                    ...c,
                                    unread_count: 0,
                                    last_message: {
                                        id: responseData.id,
                                        conversation_id: conv.id,
                                        sender_id: auth.user.id,
                                        tipe_pesan: responseData.tipe_pesan,
                                        isi_pesan: responseData.isi_pesan,
                                        file_name: responseData.file_name,
                                        created_at: responseData.created_at,
                                    },
                                };
                            }
                            return c;
                        });
                        updated.sort((a, b) => {
                            const aTime = a.last_message?.created_at || a.created_at;
                            const bTime = b.last_message?.created_at || b.created_at;
                            return new Date(bTime) - new Date(aTime);
                        });
                        return [...updated];
                    });
                }
            }
        } catch (err) {
            console.error('Send failed:', err);
            setMessages((prev) => prev.filter((msg) => msg.id !== tempId));
            setMsgText(textVal);
            alert(err.response?.data?.message || 'Pesan gagal dikirim. Silakan coba lagi.');
        } finally {
            setUploadProgress(null);
        }
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return ''; if (bytes < 1024) return bytes + ' B';
        return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    };
    const getFileIcon = (type) => {
        if (!type) return '📄'; if (type.startsWith('image/')) return '🖼️';
        if (type.includes('pdf')) return '📕'; if (type.includes('word') || type.includes('document')) return '📝';
        if (type.includes('sheet') || type.includes('excel')) return '📊'; return '📄';
    };
    const formatTime = (dateStr) => new Date(dateStr).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const isOnline = (user) => {
        if (!user?.last_seen_at) return false;
        const diff = Date.now() - new Date(user.last_seen_at).getTime();
        return diff < 120000; // online if seen within 2 minutes
    };

    const lastSeenText = (user) => {
        if (!user?.last_seen_at) return 'offline';
        const diff = Date.now() - new Date(user.last_seen_at).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 2) return 'online';
        if (mins < 60) return 'last seen ' + mins + 'm ago';
        const hours = Math.floor(mins / 60);
        if (hours < 24) return 'last seen ' + hours + 'h ago';
        return 'last seen ' + Math.floor(hours / 24) + 'd ago';
    };

    const totalUnread = useMemo(() => {
        return convList.reduce((sum, c) => sum + (c.unread_count || 0), 0);
    }, [convList]);

    // Update document title + badge ikon aplikasi dengan jumlah unread
    useEffect(() => {
        const appName = import.meta.env.VITE_APP_NAME || 'Laravel';
        if (totalUnread > 0) {
            document.title = `(${totalUnread}) ${appName}`;
        } else {
            document.title = appName;
        }
        setAppBadge(totalUnread);
    }, [totalUnread]);

    const selectConversation = (id) => {
        dismissToast(id);
        if (convRef.current?.id === id) {
            markActiveRead();
            return;
        }
        router.get('/chat/' + id, {}, { preserveState: true, preserveScroll: true });
    };

    return (
        <div className="flex flex-col sm:flex-row dvh-fallback" style={{ height: '100dvh' }}>
            <Head title={conv ? conversationName : 'Chat'} />

            {/* ===== SIDEBAR: Conversation List ===== */}
            <div className={`${mobileView === 'chat' && conv ? 'hidden' : 'flex'} sm:flex w-full sm:w-[350px] lg:w-[400px] flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0`}>
                {/* Header */}
                <div className="safe-area-top brand-gradient flex items-center justify-between px-4 py-3 text-white">
                    <div className="relative" ref={menuRef}>
                        <button onClick={() => setShowMenu(!showMenu)}
                            className="flex items-center gap-2 rounded-full py-1 pr-2 hover:bg-white/10 dark:hover:bg-slate-900/10">
                            <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/20 dark:bg-slate-900/20 text-xs font-bold">
                                {auth.user?.name?.charAt(0).toUpperCase() || '?'}
                                {totalUnread > 0 && (
                                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white ring-2 ring-brand-500">
                                        {totalUnread > 99 ? '99+' : totalUnread}
                                    </span>
                                )}
                            </div>
                            <span className="hidden sm:block text-sm font-medium max-w-[120px] truncate">{auth.user?.name}</span>
                        </button>
                        {showMenu && (
                            <div className="absolute left-0 top-12 z-50 w-48 rounded-lg bg-white dark:bg-slate-900 py-1 shadow-lg ring-1 ring-black/5">
                                <div className="border-b border-gray-100 px-4 py-2">
                                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{auth.user?.name}</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">@{auth.user?.username}</p>
                                </div>
                                <button onClick={handleLogout}
                                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50">
                                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"/>
                                    </svg>
                                    Keluar
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-1">
                        <ThemeToggle />
                        <button onClick={() => setShowCreateModal(true)} className="rounded-full p-2 transition-colors hover:bg-white/10 dark:hover:bg-slate-900/10">
                            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
                            </svg>
                        </button>
                    </div>
                </div>
                {/* Search — WA style */}
                <div className="bg-white dark:bg-slate-900 px-3 py-2">
                    <div className="flex items-center gap-3 rounded-lg bg-slate-100 dark:bg-slate-800 px-4 py-2">
                        <svg className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
                        </svg>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari chat atau isi pesan"
                            className="w-full border-0 bg-transparent text-sm text-slate-900 outline-none placeholder-slate-400 focus:ring-0 dark:text-slate-100 dark:placeholder-slate-500"
                        />
                        {searchQuery && (
                            <button onClick={() => setSearchQuery('')} className="shrink-0 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200" title="Bersihkan pencarian">
                                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                            </button>
                        )}
                        <svg className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                    </div>
                </div>
                {/* Notifikasi */}
                {notifState === 'default' && (
                    <div className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-[11px] text-brand-800 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200">
                        <span className="mt-0.5">🔔</span>
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold">Aktifkan notifikasi</p>
                            <p className="mt-0.5 opacity-80">Pesan baru langsung muncul walau aplikasi di background.</p>
                        </div>
                        <button
                            type="button"
                            onClick={enableNotifications}
                            className="shrink-0 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-700"
                        >
                            Aktifkan
                        </button>
                    </div>
                )}
                {notifState === 'denied' && (
                    <div className="mx-3 mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                        🔕 Notifikasi diblokir. Izinkan lewat pengaturan situs di browser.
                    </div>
                )}
                {/* List */}
                <div className="flex-1 overflow-y-auto wa-scroll">
                    {searchQuery.trim().length >= 2 && (
                        <div className="border-b border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40">
                            <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                {searchingMessages ? 'Mencari pesan…' : `Pesan (${messageResults.length})`}
                            </p>
                            {messageResults.length === 0 && !searchingMessages ? (
                                <p className="px-4 pb-3 text-xs text-slate-400 dark:text-slate-500">Tidak ada pesan yang cocok</p>
                            ) : messageResults.map((result) => {
                                const title = result.conversation?.tipe === 'grup'
                                    ? (result.conversation?.nama_grup || 'Grup')
                                    : (result.conversation?.members || []).filter((m) => m.id !== auth.user.id).map((m) => m.name).join(', ');
                                return (
                                    <button
                                        key={result.id}
                                        onClick={() => selectConversation(result.conversation_id)}
                                        className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white dark:hover:bg-slate-800"
                                    >
                                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600/10 text-xs font-bold text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                                            {title ? title.charAt(0).toUpperCase() : '?'}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</span>
                                                <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                                                    {new Date(result.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                                                </span>
                                            </span>
                                            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                                                <span className="font-medium">{result.sender?.name}: </span>{result.isi_pesan}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    {filteredConvList.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center text-slate-500 dark:text-slate-400">
                            <svg className="mb-6 h-24 w-24 opacity-40" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z"/>
                                <path d="M7 9h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2z"/>
                            </svg>
                            <p className="text-sm font-medium">Belum ada percakapan</p>
                            <p className="mt-1 text-xs">Tap ikon + untuk memulai chat</p>
                        </div>
                    ) : (
                        filteredConvList.map((c) => {
                            const ou = c.members?.filter((m) => m.id !== auth.user.id);
                            const name = c.tipe === 'grup' ? c.nama_grup : ou?.map((m) => m.name).join(', ');
                            const initLetter = c.tipe === 'grup' ? (c.nama_grup || 'G').charAt(0).toUpperCase()
                                : (ou?.[0]?.name || '?').charAt(0).toUpperCase();
                            const isActive = conv?.id === c.id;
                            // Format timestamp like WA
                            const fmtTime = (ts) => {
                                if (!ts) return '';
                                const d = new Date(ts);
                                const now = new Date();
                                const diff = now - d;
                                const oneDay = 86400000;
                                if (diff < oneDay && d.getDate() === now.getDate()) {
                                    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                }
                                if (diff < 2 * oneDay && (d.getDate() === now.getDate() - 1 || (now.getDay() === 0 && d.getDay() === 6))) {
                                    return 'Kemarin';
                                }
                                if (diff < 7 * oneDay) {
                                    return d.toLocaleDateString('id-ID', { weekday: 'short' });
                                }
                                return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
                            };
                            // Preview text
                            const previewText = c.last_message?.tipe_pesan === 'file'
                                ? '📎 ' + (c.last_message.file_name || 'File')
                                : (c.last_message?.isi_pesan || '');
                            return (
                                <div key={c.id}
                                    onClick={() => selectConversation(c.id)}
                                    className={`group flex cursor-pointer items-center gap-3 border-b border-slate-200 dark:border-slate-700 px-4 py-3 transition-colors ${
                                        isActive ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                                    }`}>
                                    {/* Avatar with online dot */}
                                    <div className="relative shrink-0">
                                        <div className={`flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold ${
                                            isActive ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                                        }`}>{initLetter}</div>
                                        {(() => {
                                            const peer = c.tipe === 'personal' ? (c.members || []).find((m) => m.id !== auth.user.id) : null;
                                            if (!peer) return null;
                                            const online = (c.id === conv?.id && onlineIds.includes(peer.id))
                                                || (peer.last_seen_at && Date.now() - new Date(peer.last_seen_at).getTime() < 120000);
                                            return online ? (
                                                <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" title="online" />
                                            ) : null;
                                        })()}
                                        {c.unread_count > 0 && (
                                            <span className="absolute -right-1 -top-1 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white shadow ring-2 ring-white dark:ring-slate-900">
                                                {c.unread_count > 99 ? '99+' : c.unread_count}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-baseline justify-between">
                                            <h3 className={`truncate text-[15px] ${c.unread_count > 0 ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-900 dark:text-slate-100'}`}>{name}</h3>
                                            <span className="ml-2 shrink-0 text-[12px] text-slate-500 dark:text-slate-400">
                                                {fmtTime(c.last_message?.created_at)}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {c.last_message?.sender_id === auth.user.id && (
                                                <span className="text-[11px] text-slate-400 dark:text-slate-500">✓✓</span>
                                            )}
                                            <p className={`truncate text-[14px] ${c.unread_count > 0 ? 'text-slate-700 dark:text-slate-300 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                                                {c.id === conv?.id && typingUsers.length > 0
                                                    ? <span className="italic text-brand-600 dark:text-brand-400">sedang mengetik…</span>
                                                    : (previewText || (c.tipe === 'grup' ? (ou?.map(m => m.name).join(', ') || '') : ''))}
                                            </p>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); deleteConversation(c); }}
                                                className="ml-auto shrink-0 rounded-full p-1 text-slate-400 opacity-0 transition-all hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-red-500/10"
                                                title={c.tipe === 'grup' ? 'Keluar dari grup' : 'Hapus percakapan'}
                                            >
                                                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* ===== MAIN: Chat View ===== */}
            <div className={`${!conv || mobileView === 'list' ? 'hidden' : 'flex'} sm:flex flex-1 flex-col min-h-0 relative`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={(e) => { e.preventDefault(); if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFileSelect(f); }}>
                {!conv ? (
                    <div className="hidden sm:flex flex-1 flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-500">
                        <svg className="mb-4 h-20 w-20 opacity-30" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z"/>
                        </svg>
                        <p className="text-lg">Pilih percakapan untuk memulai chat</p>
                    </div>
                ) : (
                    <>
                        {/* Chat Header */}
                        <div className="safe-area-top brand-gradient flex items-center gap-3 px-4 py-3 text-white shadow-sm">
                            <button onClick={() => setMobileView('list')} className="relative flex sm:hidden items-center justify-center rounded-full p-1 hover:bg-white/10 dark:hover:bg-slate-900/10">
                                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
                                </svg>
                                {totalUnread > 0 && (
                                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white ring-2 ring-brand-500">
                                        {totalUnread > 99 ? '99+' : totalUnread}
                                    </span>
                                )}
                            </button>
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-sm font-bold text-slate-500 dark:text-slate-400">
                                {conv.tipe === 'grup' ? (conv.nama_grup || 'G').charAt(0).toUpperCase()
                                    : (otherMembers[0]?.name || '?').charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                                <h2 className="truncate text-base font-semibold">{conversationName}</h2>
                                <p className="truncate text-xs text-white/75">
                                    {typingUsers.length > 0
                                        ? (typingUsers.length === 1
                                            ? `${typingUsers[0]} sedang mengetik…`
                                            : `${typingUsers.slice(0, 2).join(', ')} sedang mengetik…`)
                                        : conv.tipe === 'grup'
                                            ? `${conv.members?.length || 0} anggota${onlineIds.length > 0 ? ` · ${onlineIds.length} online` : ''}`
                                            : (isUserOnline(otherMembers[0]) ? 'online' : lastSeenText(otherMembers[0]))}
                                </p>
                            </div>
                            {conv.tipe === 'grup' && (
                                <div className="relative">
                                    <button
                                        onClick={() => setGroupMenuOpen((prev) => !prev)}
                                        className="rounded-full p-1.5 transition-colors hover:bg-white/10 dark:hover:bg-slate-900/30"
                                        title="Kelola grup"
                                    >
                                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>
                                    </button>
                                    {groupMenuOpen && (
                                        <>
                                            <div className="fixed inset-0 z-30" onClick={() => setGroupMenuOpen(false)} />
                                            <div className="absolute right-0 top-11 z-40 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-soft dark:border-slate-700 dark:bg-slate-900">
                                                <button
                                                    onClick={() => { setGroupMenuOpen(false); openGroupModal(); }}
                                                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                                >
                                                    👥 Kelola grup
                                                </button>
                                                <button
                                                    onClick={() => { setGroupMenuOpen(false); deleteConversation(conv); }}
                                                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                                                >
                                                    🚪 Keluar grup
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                            <ThemeToggle />
                        </div>

                        {/* Messages */}
                        <div id="messages-container" className="chat-bg flex-1 overflow-y-auto px-3 pt-3 pb-20 wa-scroll text-slate-900 dark:text-slate-100 min-h-0"
                            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); }}
                            onDragLeave={(e) => { e.preventDefault(); if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }}
                            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFileSelect(f); }}>
                            {loading && <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">Memuat pesan lama...</div>}
                            <div className="space-y-1">
                                {messages.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
                                        <p className="text-sm">Belum ada pesan</p>
                                        <p className="mt-1 text-xs">Kirim pesan pertama!</p>
                                    </div>
                                ) : messages.map((msg, idx) => {
                                    const isMine = msg.sender_id === auth.user.id;
                                    const showSender = !isMine && (idx === 0 || messages[idx - 1]?.sender_id !== msg.sender_id);
                                    const isDeleted = Boolean(msg.deleted_at);
                                    return (
                                        <div key={msg.id} className={`group flex items-end gap-1 ${isMine ? 'justify-end' : 'justify-start'} ${showSender ? 'mt-3' : 'mt-0.5'}`}>
                                            {isMine && !isDeleted && (
                                                <div className="mb-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                                    <button onClick={() => setReplyTo(msg)} title="Balas"
                                                        className="rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200">
                                                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg>
                                                    </button>
                                                    <button onClick={() => deleteMessage(msg)} title="Hapus"
                                                        className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10">
                                                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                                                    </button>
                                                </div>
                                            )}
                                            <div className={`relative max-w-[75%] ${isMine ? 'wa-bubble-mine' : 'wa-bubble-other shadow-sm'} px-3 py-1.5`}>
                                                {showSender && <p className="mb-0.5 text-xs font-semibold text-brand-600 dark:text-brand-400">{msg.sender?.name}</p>}
                                                {msg.reply_to && (
                                                    <div className={`mb-1 rounded-lg border-l-2 px-2 py-1 text-[11px] ${isMine ? 'border-white/60 bg-white/15 text-white/85' : 'border-brand-500 bg-brand-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                                                        <p className="font-semibold">{msg.reply_to.sender?.name || 'Pesan'}</p>
                                                        <p className="truncate">{msg.reply_to.isi_pesan || msg.reply_to.file_name || 'Pesan'}</p>
                                                    </div>
                                                )}
                                                {isDeleted ? (
                                                    <p className="italic opacity-70" style={{ fontSize: '14px', lineHeight: '20px', margin: 0 }}>Pesan telah dihapus</p>
                                                ) : msg.tipe_pesan === 'file' ? (
                                                    <div>
                                                        {msg.file_type?.startsWith('image/') && msg.file_path ? (
                                                            <div className="-mx-3 -mt-1.5 mb-1">
                                                                <img src={'/storage/' + msg.file_path} alt={msg.file_name}
                                                                    className="max-h-64 w-full cursor-pointer rounded-t-lg object-cover hover:opacity-90 transition"
                                                                    onClick={() => setLightbox({ src: '/storage/' + msg.file_path, name: msg.file_name })} />
                                                                {msg.file_name && <p className={`px-3 pt-1 text-xs truncate ${isMine ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'}`}>{msg.file_name}</p>}
                                                            </div>
                                                        ) : (
                                                            <a href={'/storage/' + msg.file_path} target="_blank" rel="noopener noreferrer"
                                                               className="flex items-center gap-2 rounded-lg bg-black/5 p-2 hover:bg-black/10">
                                                                <span className="text-xl">{getFileIcon(msg.file_type)}</span>
                                                                <div className="min-w-0">
                                                                    <p className="truncate text-sm font-medium">{msg.file_name || 'File'}</p>
                                                                    <p className="text-xs opacity-70">{formatFileSize(msg.file_size)}</p>
                                                                </div>
                                                            </a>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <p style={{fontSize:'14px',lineHeight:'20px',whiteSpace:'pre-wrap',margin:0}}>
                                                        {msg.isi_pesan}
                                                    </p>
                                                )}
                                                <div className={`-mr-1 -mb-0.5 flex items-center justify-end gap-0.5 text-[11px] ${isMine ? 'text-white/75' : 'text-slate-500 dark:text-slate-400'}`}>
                                                    <span>{new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                                                    {isMine && <span className={msg.read_at ? 'text-sky-200' : ''}>{msg.read_at ? '✓✓' : '✓'}</span>}
                                                </div>
                                            </div>
                                            {!isMine && !isDeleted && (
                                                <button onClick={() => setReplyTo(msg)} title="Balas"
                                                    className="mb-1 rounded-full p-1 text-slate-400 opacity-0 transition-opacity hover:bg-slate-200/70 hover:text-slate-600 group-hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-slate-200">
                                                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg>
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                                <div ref={messagesEndRef} />
                            </div>
                        </div>

                        {/* Upload progress */}
                        {uploadProgress !== null && (
                            <div className="bg-slate-100 dark:bg-slate-900 px-4 py-2">
                                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                    <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: uploadProgress + '%' }} />
                                </div>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Mengupload... {uploadProgress}%</p>
                            </div>
                        )}

                        {/* File preview */}
                        {filePreview && (
                            <div className="bg-slate-100 dark:bg-slate-900 px-3 py-2">
                                <div className="flex items-center gap-3 rounded-lg bg-white dark:bg-slate-900 p-2">
                                    {filePreview.isImage ? <img src={filePreview.url} alt="preview" className="h-10 w-10 rounded object-cover" />
                                        : <span className="text-2xl">📎</span>}
                                    <div className="flex-1 min-w-0">
                                        <p className="truncate text-sm font-medium">{filePreview.name}</p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">{filePreview.size}</p>
                                    </div>
                                    <button onClick={() => clearFileSelection()}
                                        className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300">
                                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
                                        </svg>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Input */}
                        <div className="bg-slate-100 dark:bg-slate-900 px-3 py-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)' }}>
                            {replyTo && (
                                <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-brand-500 bg-white px-3 py-2 shadow-sm dark:bg-slate-800">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-brand-600 dark:text-brand-400">{replyTo.sender?.name || 'Pesan'}</p>
                                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{replyTo.isi_pesan || replyTo.file_name || 'Pesan'}</p>
                                    </div>
                                    <button type="button" onClick={() => setReplyTo(null)} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200" title="Batalkan balasan">
                                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                                    </button>
                                </div>
                            )}
                            <form onSubmit={sendMessage} className="flex items-center gap-2">
                                <button type="button" onClick={() => fileInputRef.current?.click()}
                                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-slate-900/50">
                                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/>
                                    </svg>
                                </button>
                                <input type="file" ref={fileInputRef} className="hidden"
                                    onChange={(e) => handleFileSelect(e.target.files[0])}
                                    accept=".jpg,.jpeg,.png,.pdf,.docx,.xlsx,.doc,.xls,.txt,.csv" />
                                <div className="flex-1">
                                    <input type="text" value={msgText}
                                        onChange={(e) => { setMsgText(e.target.value); handleTypingActivity(); }}
                                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(e); } }}
                                        placeholder={replyTo ? `Balas ${replyTo.sender?.name || 'pesan'}...` : 'Ketik pesan'}
                                        className="w-full rounded-full border-0 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none shadow-sm placeholder-slate-400 focus:ring-0 dark:bg-slate-900 dark:text-slate-100 dark:placeholder-slate-500" />
                                </div>
                                <button type="submit" disabled={!msgText && !selectedFile}
                                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-600 transition-transform hover:scale-105 active:scale-95 disabled:opacity-30">
                                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M1.101 21.757L23.8 12.028 1.101 2.3l.011 7.912 13.623 1.816-13.623 1.817-.011 7.912z"/>
                                    </svg>
                                </button>
                            </form>
                        </div>

                        {/* Drag overlay */}
                        {dragOver && (
                            <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-brand-600/20">
                                <div className="rounded-2xl border-2 border-dashed border-brand-500 bg-white/95 dark:bg-slate-900/95 p-8 text-center shadow-xl">
                                    <p className="text-lg font-semibold text-brand-600 dark:text-brand-400">Lepaskan file di sini</p>
                                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">PDF, DOCX, XLSX, JPG, PNG (maks 20MB)</p>
                                </div>
                            </div>
                        )}

                        {/* Lightbox */}
                        {lightbox && (
                            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={() => setLightbox(null)}>
                                <div className="relative max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
                                    <img src={lightbox.src} alt={lightbox.name} className="max-h-[85vh] max-w-full rounded-lg object-contain" />
                                    <div className="mt-3 flex items-center justify-center gap-3">
                                        <a href={lightbox.src} download className="rounded-full bg-white/20 dark:bg-slate-900/20 px-5 py-2 text-sm text-white backdrop-blur hover:bg-white/30 dark:hover:bg-slate-900/30">⬇ Download</a>
                                        <button onClick={() => setLightbox(null)} className="rounded-full bg-white/20 dark:bg-slate-900/20 px-5 py-2 text-sm text-white backdrop-blur hover:bg-white/30 dark:hover:bg-slate-900/30">✕ Tutup</button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* FAB for new chat (mobile only) */}
            {mobileView === 'list' && (
                <button onClick={() => setShowCreateModal(true)}
                    className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-500 text-white shadow-lg hover:bg-brand-500 sm:hidden">
                    <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
                </button>
            )}

            {/* Create Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
                    <div className="w-full rounded-t-2xl bg-white dark:bg-slate-900 p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-lg font-semibold">Percakapan Baru</h2>
                            <button onClick={() => setShowCreateModal(false)} className="text-slate-500 dark:text-slate-400">
                                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                            </button>
                        </div>
                        <form onSubmit={createConversation}>
                            {auth.user?.role !== 'guest' && (
                                <div className="mb-4">
                                    <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Tipe</label>
                                    <select value={data.tipe} onChange={(e) => setData('tipe', e.target.value)}
                                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-brand-500">
                                        <option value="personal">Personal</option>
                                        <option value="grup">Grup</option>
                                    </select>
                                </div>
                            )}
                            {data.tipe === 'grup' && (
                                <div className="mb-4">
                                    <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Nama Grup</label>
                                    <input type="text" value={data.nama_grup} onChange={(e) => setData('nama_grup', e.target.value)}
                                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-brand-500" placeholder="Nama grup..." />
                                </div>
                            )}
                            <div className="mb-4">
                                <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Anggota</label>
                                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                                    {users.map((user) => (
                                        <label key={user.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-400">
                                                {user.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-sm font-medium">{user.name}</p>
                                                <p className="text-xs text-slate-500 dark:text-slate-400">@{user.username}</p>
                                            </div>
                                            <input type="checkbox" checked={data.members.includes(user.id)}
                                                onChange={() => toggleMember(user.id)} className="h-5 w-5 rounded accent-brand-500" />
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <button type="submit" disabled={processing || data.members.length === 0}
                                className="w-full rounded-lg bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
                                Buat Percakapan
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Popup notifikasi pesan masuk */}
            <div className="pointer-events-none fixed right-3 top-16 z-[60] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:top-20">
                {toasts.map((toast) => (
                    <div
                        key={toast.conversationId}
                        onClick={() => selectConversation(toast.conversationId)}
                        className="pointer-events-auto flex w-full animate-fade-up cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 text-left shadow-soft backdrop-blur transition-transform hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-900/95"
                    >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                            {(toast.sender || '?').charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{toast.sender}</p>
                            <p className="mt-0.5 line-clamp-2 truncate text-xs text-slate-500 dark:text-slate-400">{toast.body}</p>
                            <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-brand-600 dark:text-brand-400">Pesan baru · klik untuk buka</p>
                        </div>
                        <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); dismissToast(toast.conversationId); }}
                            className="shrink-0 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            title="Tutup"
                        >
                            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                        </button>
                    </div>
                ))}
            </div>

            {/* Group Management Modal */}
            {showGroupModal && conv && conv.tipe === 'grup' && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
                    <div className="wa-scroll max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl dark:bg-slate-900 sm:max-w-lg sm:rounded-2xl">
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-lg font-semibold">Kelola Grup</h2>
                            <button onClick={() => setShowGroupModal(false)} className="rounded-full p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
                                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                            </button>
                        </div>

                        <div className="mb-5">
                            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Nama Grup</label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={groupNameInput}
                                    onChange={(e) => setGroupNameInput(e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-950"
                                    placeholder="Nama grup..."
                                />
                                <button
                                    onClick={saveGroupName}
                                    disabled={groupBusy || !groupNameInput.trim() || groupNameInput.trim() === (conv.nama_grup || '')}
                                    className="shrink-0 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
                                >
                                    Simpan
                                </button>
                            </div>
                        </div>

                        <div className="mb-5">
                            <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">Anggota ({groupMembers.length})</p>
                            <div className="space-y-1">
                                {groupMembers.map((member) => (
                                    <div key={member.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                            {(member.name || '?').charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium">{member.name}</p>
                                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">@{member.username}</p>
                                        </div>
                                        {member.id === auth.user.id ? (
                                            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">Anda</span>
                                        ) : (
                                            <button
                                                onClick={() => removeGroupMember(member.id)}
                                                disabled={groupBusy}
                                                className="rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-500/10"
                                            >
                                                Keluarkan
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div>
                            <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">Tambah Anggota</p>
                            <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-700">
                                {users.filter((user) => !groupMembers.some((member) => member.id === user.id)).length === 0 ? (
                                    <p className="px-2 py-3 text-center text-xs text-slate-400 dark:text-slate-500">Semua pengguna sudah ada di grup ini</p>
                                ) : users
                                    .filter((user) => !groupMembers.some((member) => member.id === user.id))
                                    .map((user) => (
                                        <label key={user.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                                {(user.name || '?').charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium">{user.name}</p>
                                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">@{user.username}</p>
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={newMemberIds.includes(user.id)}
                                                onChange={() => setNewMemberIds((prev) => prev.includes(user.id)
                                                    ? prev.filter((id) => id !== user.id)
                                                    : [...prev, user.id])}
                                                className="h-5 w-5 rounded accent-brand-500"
                                            />
                                        </label>
                                    ))}
                            </div>
                            <button
                                onClick={addGroupMembers}
                                disabled={groupBusy || newMemberIds.length === 0}
                                className="mt-3 w-full rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
                            >
                                Tambah {newMemberIds.length > 0 ? `(${newMemberIds.length})` : ''}
                            </button>
                        </div>
                    </div>
                </div>
            )}


        </div>
    );
}