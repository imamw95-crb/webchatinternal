<?php

namespace App\Events;

use App\Models\Message;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class MessageSent implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public Message $message;

    public function __construct(Message $message)
    {
        $this->message = $message->load([
            'sender:id,name,username',
            'replyTo:id,sender_id,tipe_pesan,isi_pesan,file_name',
            'replyTo.sender:id,name,username',
        ]);
    }

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel('conversation.' . $this->message->conversation_id),
        ];
    }

    public function broadcastAs(): string
    {
        return 'message.sent';
    }

    public function broadcastWith(): array
    {
        $reply = $this->message->replyTo;

        return [
            'id' => $this->message->id,
            'conversation_id' => $this->message->conversation_id,
            'sender_id' => $this->message->sender_id,
            'sender' => [
                'id' => $this->message->sender->id,
                'name' => $this->message->sender->name,
                'username' => $this->message->sender->username,
            ],
            'reply_to_id' => $this->message->reply_to_id,
            'reply_to' => $reply ? [
                'id' => $reply->id,
                'tipe_pesan' => $reply->tipe_pesan,
                'isi_pesan' => $reply->isi_pesan,
                'file_name' => $reply->file_name,
                'sender' => [
                    'id' => $reply->sender?->id,
                    'name' => $reply->sender?->name,
                ],
            ] : null,
            'tipe_pesan' => $this->message->tipe_pesan,
            'isi_pesan' => $this->message->isi_pesan,
            'file_path' => $this->message->file_path,
            'file_type' => $this->message->file_type,
            'file_name' => $this->message->file_name,
            'file_size' => $this->message->file_size,
            'read_at' => $this->message->read_at,
            'created_at' => $this->message->created_at,
        ];
    }
}
