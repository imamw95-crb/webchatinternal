<?php

use App\Models\Conversation;
use Illuminate\Support\Facades\Broadcast;

Broadcast::routes();

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (int) $user->id === (int) $id;
});

Broadcast::channel('conversation.{conversationId}', function ($user, $conversationId) {
    return Conversation::where('id', $conversationId)
        ->whereHas('members', fn($q) => $q->where('user_id', $user->id))
        ->exists();
});

// Presence channel untuk status online per percakapan
Broadcast::channel('room.{conversationId}', function ($user, $conversationId) {
    $isMember = Conversation::where('id', $conversationId)
        ->whereHas('members', fn($q) => $q->where('user_id', $user->id))
        ->exists();

    if (! $isMember) {
        return false;
    }

    return [
        'id' => $user->id,
        'name' => $user->name,
        'username' => $user->username,
    ];
});
