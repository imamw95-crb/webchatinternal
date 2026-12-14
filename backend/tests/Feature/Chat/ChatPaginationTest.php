<?php

namespace Tests\Feature\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ChatPaginationTest extends TestCase
{
    use RefreshDatabase;

    public function test_first_page_contains_the_newest_messages(): void
    {
        $user = User::factory()->create([
            'role' => User::ROLE_USER_INTERNAL,
            'status_aktif' => true,
        ]);

        $conversation = Conversation::create(['tipe' => 'personal']);
        $conversation->members()->attach($user->id);

        for ($i = 1; $i <= 60; $i++) {
            $message = new Message([
                'conversation_id' => $conversation->id,
                'sender_id' => $user->id,
                'tipe_pesan' => 'text',
                'isi_pesan' => "pesan {$i}",
            ]);
            $message->created_at = now()->addSeconds($i);
            $message->updated_at = $message->created_at;
            $message->save();
        }

        $response = $this->actingAs($user)->get('/chat/'.$conversation->id);

        $response->assertOk();
        $response->assertInertia(fn (Assert $page) => $page
            ->component('Chat/Main')
            ->has('messages.data', 50)
            ->where('messages.data.0.isi_pesan', 'pesan 11')
            ->where('messages.data.49.isi_pesan', 'pesan 60'));
    }
}
