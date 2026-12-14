<?php

namespace App\Http\Controllers;

use App\Events\ConversationNewMessage;
use App\Events\MessageDeleted;
use App\Events\MessageSent;
use App\Events\MessagesRead;
use App\Events\UserTyping;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;

class ChatController extends Controller
{
    public function main(?Conversation $conversation = null)
    {
        $user = Auth::user();
        $userId = $user->id;

        // Redirect guest users to their chat start page if no conversation is selected
        if ($user->isGuest() && !$conversation) {
            return redirect()->route('guest.chat.start');
        }

        $conversations = $this->getConversationsList($userId);

        $activeConversation = null;
        $messages = null;

        if ($conversation && $conversation->members()->where('user_id', $userId)->exists()) {
            $conversation->load('members:id,name,username,last_seen_at');
            $messages = $this->paginateMessages($conversation);

            $activeConversation = $conversation;
        }

        return Inertia::render('Chat/Main', [
            'conversations' => $conversations,
            'activeConversation' => $activeConversation,
            'messages' => $messages,
        ]);
    }

    /**
     * Latest chunk first (page 1 always holds the newest messages) while
     * keeping the items of each page in ascending order for display.
     */
    private function paginateMessages(Conversation $conversation)
    {
        $paginator = $conversation->messages()
            ->with([
                'sender:id,name,username',
                'replyTo:id,sender_id,tipe_pesan,isi_pesan,file_name',
                'replyTo.sender:id,name,username',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(50);

        return $paginator->setCollection(
            $paginator->getCollection()->reverse()->values()
        );
    }

    private function getConversationsList($userId)
    {
        return Conversation::whereHas('members', fn($q) => $q->where('user_id', $userId))
            ->with(['members:id,name,username,last_seen_at'])
            ->with(['messages' => function ($q) {
                $q->latest()->take(1);
            }])
            ->withCount(['messages as unread_count' => function ($q) use ($userId) {
                $q->where('sender_id', '!=', $userId)->whereNull('read_at');
            }])
            ->get()
            ->map(function ($conv) use ($userId) {
                $lastMessage = $conv->messages->first();
                unset($conv->messages);

                $conv->last_message = $lastMessage;
                return $conv;
            })
            ->sortByDesc(function ($conv) {
                return $conv->last_message?->created_at ?? $conv->created_at;
            })
            ->values();
    }

    public function show(Conversation $conversation)
    {
        if (!$conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $messages = $this->paginateMessages($conversation);

        $conversation->load('members:id,name,username,last_seen_at');

        return Inertia::render('Chat/Show', [
            'conversation' => $conversation,
            'messages' => $messages,
        ]);
    }

    public function messages(Conversation $conversation, Request $request)
    {
        if (!$conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $messages = $this->paginateMessages($conversation);

        return response()->json($messages);
    }

    public function sendMessage(Request $request, Conversation $conversation)
    {
        if (!$conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $request->validate([
            'isi_pesan' => 'required_without:file|string|nullable',
            'reply_to_id' => ['nullable', 'integer', 'exists:messages,id'],
            'file' => ['nullable', 'file', 'max:20480', function ($attribute, $value, $fail) {
                $allowed = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'pdf', 'docx', 'xlsx', 'doc', 'xls', 'txt', 'csv'];
                $ext = strtolower($value->getClientOriginalExtension());
                if (!in_array($ext, $allowed)) {
                    $fail('Tipe file tidak didukung.');
                }
            }],
        ]);

        if ($request->filled('reply_to_id')) {
            $replyExists = Message::where('id', $request->reply_to_id)
                ->where('conversation_id', $conversation->id)
                ->exists();

            if (! $replyExists) {
                return response()->json(['message' => 'Pesan balasan tidak ditemukan.'], 422);
            }
        }

        $messageData = [
            'conversation_id' => $conversation->id,
            'sender_id' => Auth::id(),
            'reply_to_id' => $request->reply_to_id,
            'tipe_pesan' => 'text',
            'isi_pesan' => $request->isi_pesan,
        ];

        if ($request->hasFile('file')) {
            $file = $request->file('file');

            if ($file->isValid()) {
                // Read file metadata BEFORE moving
                $fileType = $file->getClientMimeType();
                $fileName = $file->getClientOriginalName();
                $fileSize = $file->getSize();
                $fileExt = $file->getClientOriginalExtension();

                // Use move() directly to bypass Laravel/Symfony filesystem (the
                // production server has no ext-fileinfo). public/storage is a symlink
                // to storage/app/public, so this lands in the same served location
                // as the "public" disk would.
                $relativeDir = 'uploads/' . date('Y/m/d') . '/' . Auth::id();
                $filename = uniqid() . '.' . $fileExt;
                $absoluteDir = public_path('storage/' . $relativeDir);

                if (!is_dir($absoluteDir)) {
                    mkdir($absoluteDir, 0755, true);
                }

                $file->move($absoluteDir, $filename);

                $path = $relativeDir . '/' . $filename;

                $messageData['tipe_pesan'] = 'file';
                $messageData['file_path'] = $path;
                $messageData['file_type'] = $fileType;
                $messageData['file_name'] = $fileName;
                $messageData['file_size'] = $fileSize;
            }
        }

        $message = Message::create($messageData);

        // Keep conversation timestamps in sync for admin/peek ordering.
        $conversation->touch();

        try {
            broadcast(new MessageSent($message))->toOthers();

            // Broadcast sidebar notification to all members (except sender)
            $conversation->members()
                ->where('user_id', '!=', Auth::id())
                ->pluck('users.id')
                ->each(fn ($memberId) => broadcast(new ConversationNewMessage($memberId, $message)));
        } catch (\Throwable $e) {
            Log::warning('Broadcast pesan gagal: ' . $e->getMessage());
        }

        if ($request->wantsJson()) {
            return response()->json($message->load([
                'sender:id,name,username',
                'replyTo:id,sender_id,tipe_pesan,isi_pesan,file_name',
                'replyTo.sender:id,name,username',
            ]));
        }

        return redirect()->back();
    }

    public function destroy(Conversation $conversation)
    {
        if (!$conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        // Only allow delete if user is creator or solo member (for personal chats)
        $memberCount = $conversation->members()->count();
        if ($memberCount > 1 && $conversation->tipe === 'personal') {
            // For personal chats with 2 people, just remove the current user
            $conversation->members()->detach(Auth::id());
        } else {
            // For groups or solo conversations, delete completely
            $conversation->messages()->delete();
            $conversation->members()->detach();
            $conversation->delete();
        }

        if (request()->wantsJson()) {
            return response()->json(['success' => true]);
        }

        return redirect()->route('chat.main');
    }

    public function markAsRead(Conversation $conversation)
    {
        if (!$conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $readAt = now();

        $updated = Message::where('conversation_id', $conversation->id)
            ->where('sender_id', '!=', Auth::id())
            ->whereNull('read_at')
            ->update(['read_at' => $readAt]);

        if ($updated > 0) {
            try {
                broadcast(new MessagesRead($conversation->id, Auth::id(), $readAt->toIso8601String()))->toOthers();
            } catch (\Throwable $e) {
                Log::warning('Broadcast status baca gagal: ' . $e->getMessage());
            }
        }

        return response()->json(['success' => true]);
    }

    public function typing(Request $request, Conversation $conversation)
    {
        if (! $conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $user = Auth::user();

        try {
            broadcast(new UserTyping(
                $conversation->id,
                ['id' => $user->id, 'name' => $user->name],
                $request->boolean('typing', true)
            ))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcast typing gagal: ' . $e->getMessage());
        }

        return response()->json(['success' => true]);
    }

    public function deleteMessage(Message $message)
    {
        $user = Auth::user();

        if ($message->sender_id !== $user->id && ! $user->isAdmin()) {
            abort(403);
        }

        if ($message->trashed()) {
            return response()->json(['success' => true]);
        }

        $message->forceFill([
            'isi_pesan' => null,
            'file_path' => null,
            'file_type' => null,
            'file_name' => null,
            'file_size' => null,
        ])->save();

        $message->delete();

        try {
            broadcast(new MessageDeleted($message))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcast hapus pesan gagal: ' . $e->getMessage());
        }

        return response()->json(['success' => true]);
    }

    public function searchMessages(Request $request)
    {
        $q = trim((string) $request->query('q'));

        if (mb_strlen($q) < 2) {
            return response()->json(['data' => []]);
        }

        $messages = Message::query()
            ->whereHas('conversation.members', fn ($query) => $query->where('user_id', Auth::id()))
            ->where('isi_pesan', 'like', '%' . $q . '%')
            ->with([
                'sender:id,name,username',
                'conversation:id,tipe,nama_grup',
                'conversation.members:id,name,username',
            ])
            ->latest()
            ->limit(20)
            ->get()
            ->map(fn (Message $message) => [
                'id' => $message->id,
                'conversation_id' => $message->conversation_id,
                'isi_pesan' => $message->isi_pesan,
                'created_at' => $message->created_at,
                'sender' => [
                    'id' => $message->sender?->id,
                    'name' => $message->sender?->name,
                ],
                'conversation' => [
                    'id' => $message->conversation_id,
                    'tipe' => $message->conversation?->tipe,
                    'nama_grup' => $message->conversation?->nama_grup,
                    'members' => $message->conversation?->members
                        ->map(fn (User $member) => ['id' => $member->id, 'name' => $member->name]) ?? [],
                ],
            ]);

        return response()->json(['data' => $messages]);
    }

    public function updateGroup(Request $request, Conversation $conversation)
    {
        abort_unless($conversation->tipe === 'grup', 422, 'Hanya berlaku untuk grup.');

        if (! $conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $validated = $request->validate([
            'nama_grup' => ['required', 'string', 'max:255'],
        ]);

        $conversation->update(['nama_grup' => $validated['nama_grup']]);

        return response()->json([
            'success' => true,
            'nama_grup' => $conversation->nama_grup,
        ]);
    }

    public function addMembers(Request $request, Conversation $conversation)
    {
        abort_unless($conversation->tipe === 'grup', 422, 'Hanya berlaku untuk grup.');

        if (! $conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        $validated = $request->validate([
            'members' => ['required', 'array', 'min:1'],
            'members.*' => ['integer', 'exists:users,id'],
        ]);

        $conversation->members()->syncWithoutDetaching($validated['members']);

        return response()->json([
            'success' => true,
            'members' => $conversation->members()->get(['users.id', 'name', 'username']),
        ]);
    }

    public function removeMember(Conversation $conversation, User $user)
    {
        abort_unless($conversation->tipe === 'grup', 422, 'Hanya berlaku untuk grup.');

        if (! $conversation->members()->where('user_id', Auth::id())->exists()) {
            abort(403);
        }

        if ($user->id !== Auth::id() && ! Auth::user()->isAdmin()) {
            abort(403);
        }

        $conversation->members()->detach($user->id);

        if ($conversation->members()->count() === 0) {
            $conversation->messages()->delete();
            $conversation->delete();
        }

        return response()->json(['success' => true]);
    }

    public function users()
    {
        $user = Auth::user();

        $query = User::where('id', '!=', $user->id)
            ->where('status_aktif', true);

        if ($user->isUserInternal()) {
            // Internal: hanya lihat admin, CS, dan internal lainnya
            $query->whereIn('role', [User::ROLE_ADMIN, User::ROLE_CUSTOMER_SERVICE, User::ROLE_USER_INTERNAL]);
        } elseif ($user->isRegularUser() || $user->isGuest()) {
            // User biasa / guest: hanya lihat customer service
            $query->where('role', User::ROLE_CUSTOMER_SERVICE);
        }
        // Admin / CS: lihat semua user aktif (tanpa filter tambahan)

        $users = $query->get(['id', 'name', 'username', 'role']);

        return response()->json($users);
    }

    public function createConversation(Request $request)
    {
        $request->validate([
            'tipe' => 'required|in:personal,grup',
            'nama_grup' => 'required_if:tipe,grup|string|nullable',
            'members' => 'required|array|min:1',
            'members.*' => 'exists:users,id',
        ]);

        $user = Auth::user();

        if ($request->input('tipe') === 'personal' && count($request->input('members', [])) !== 1) {
            return back()->withErrors(['members' => 'Percakapan personal hanya untuk satu lawan bicara.']);
        }

        $allowedRoles = [];

        if ($user->isUserInternal()) {
            // Internal: hanya bisa chat dengan admin, CS, dan internal
            $allowedRoles = [User::ROLE_ADMIN, User::ROLE_CUSTOMER_SERVICE, User::ROLE_USER_INTERNAL];
        } elseif ($user->isRegularUser() || $user->isGuest()) {
            // User biasa / guest: hanya bisa chat dengan customer service
            if ($request->tipe !== 'personal') {
                return back()->withErrors(['tipe' => 'Percakapan hanya bisa dibuat dengan tipe personal.']);
            }
            $allowedRoles = [User::ROLE_CUSTOMER_SERVICE];
        }
        // Admin / CS: bisa chat dengan siapapun (allowedRoles tetap [] = tidak ada filter)

        if (!empty($allowedRoles)) {
            $notAllowed = User::whereIn('id', $request->members)
                ->whereNotIn('role', $allowedRoles)
                ->exists();

            if ($notAllowed) {
                return back()->withErrors(['members' => 'Anda tidak bisa memulai chat dengan user tersebut.']);
            }
        }

        $members = array_unique(array_merge($request->members, [Auth::id()]));

        // Check if personal conversation already exists between these two users
        if ($request->tipe === 'personal' && count($members) === 2) {
            $existing = Conversation::where('tipe', 'personal')
                ->whereHas('members', fn($q) => $q->where('user_id', $members[0]))
                ->whereHas('members', fn($q) => $q->where('user_id', $members[1]))
                ->whereDoesntHave('members', fn($q) => $q->whereNotIn('user_id', $members))
                ->first();

            if ($existing) {
                return redirect()->route('chat.main', $existing);
            }
        }

        $conversation = Conversation::create([
            'tipe' => $request->tipe,
            'nama_grup' => $request->nama_grup,
        ]);

        $conversation->members()->attach($members);

        return redirect()->route('chat.main', $conversation);
    }
}
