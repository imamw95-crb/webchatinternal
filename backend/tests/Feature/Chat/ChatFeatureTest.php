<?php

namespace Tests\Feature\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChatFeatureTest extends TestCase
{
    use RefreshDatabase;

    private function conversationWith(User $user, array $others = []): Conversation
    {
        $conversation = Conversation::create(['tipe' => 'personal']);

        if ($others === []) {
            $conversation->members()->attach($user->id);
        } else {
            $conversation->members()->attach($others);
            $conversation->members()->attach($user->id);
        }

        return $conversation;
    }

    public function test_message_can_be_sent_as_reply(): void
    {
        $user = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $conversation = $this->conversationWith($user);

        $original = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $user->id,
            'tipe_pesan' => 'text',
            'isi_pesan' => 'pesan asli',
        ]);

        $response = $this->actingAs($user)->postJson("/chat/{$conversation->id}/send", [
            'isi_pesan' => 'balasan',
            'reply_to_id' => $original->id,
        ]);

        $response->assertOk();
        $response->assertJsonPath('reply_to.id', $original->id);
        $response->assertJsonPath('reply_to.isi_pesan', 'pesan asli');

        $this->assertDatabaseHas('messages', [
            'id' => $response->json('id'),
            'reply_to_id' => $original->id,
        ]);
    }

    public function test_reply_to_message_from_another_conversation_is_rejected(): void
    {
        $user = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $conversation = $this->conversationWith($user);
        $otherConversation = $this->conversationWith($user);

        $foreign = Message::create([
            'conversation_id' => $otherConversation->id,
            'sender_id' => $user->id,
            'tipe_pesan' => 'text',
            'isi_pesan' => 'dari percakapan lain',
        ]);

        $this->actingAs($user)
            ->postJson("/chat/{$conversation->id}/send", [
                'isi_pesan' => 'balasan',
                'reply_to_id' => $foreign->id,
            ])
            ->assertStatus(422);
    }

    public function test_sender_can_delete_own_message_but_others_cannot(): void
    {
        $sender = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $other = User::factory()->create(['role' => User::ROLE_CUSTOMER_SERVICE]);
        $conversation = $this->conversationWith($sender, [$other->id]);

        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $sender->id,
            'tipe_pesan' => 'text',
            'isi_pesan' => 'akan dihapus',
        ]);

        $this->actingAs($other)
            ->deleteJson("/chat/messages/{$message->id}")
            ->assertForbidden();

        $this->actingAs($sender)
            ->deleteJson("/chat/messages/{$message->id}")
            ->assertOk();

        $this->assertSoftDeleted('messages', ['id' => $message->id]);
    }

    public function test_group_can_be_renamed_and_members_managed(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $member = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $outsider = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);

        $group = Conversation::create(['tipe' => 'grup', 'nama_grup' => 'Grup Lama']);
        $group->members()->attach([$admin->id, $member->id]);

        $this->actingAs($admin)
            ->patchJson("/chat/{$group->id}/group", ['nama_grup' => 'Grup Baru'])
            ->assertOk();
        $this->assertSame('Grup Baru', $group->fresh()->nama_grup);

        $this->actingAs($admin)
            ->postJson("/chat/{$group->id}/members", ['members' => [$outsider->id]])
            ->assertOk();
        $this->assertTrue($group->fresh()->members()->whereKey($outsider->id)->exists());

        $this->actingAs($admin)
            ->deleteJson("/chat/{$group->id}/members/{$outsider->id}")
            ->assertOk();
        $this->assertFalse($group->fresh()->members()->whereKey($outsider->id)->exists());
    }

    public function test_personal_conversation_cannot_be_renamed_as_group(): void
    {
        $user = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $conversation = $this->conversationWith($user);

        $this->actingAs($user)
            ->patchJson("/chat/{$conversation->id}/group", ['nama_grup' => 'Bukan grup'])
            ->assertStatus(422);
    }

    public function test_message_search_only_returns_messages_from_joined_conversations(): void
    {
        $user = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $other = User::factory()->create(['role' => User::ROLE_CUSTOMER_SERVICE]);

        $mine = $this->conversationWith($user);
        $theirs = Conversation::create(['tipe' => 'personal']);
        $theirs->members()->attach($other->id);

        Message::create([
            'conversation_id' => $mine->id,
            'sender_id' => $user->id,
            'tipe_pesan' => 'text',
            'isi_pesan' => 'kata kunci rahasia',
        ]);

        Message::create([
            'conversation_id' => $theirs->id,
            'sender_id' => $other->id,
            'tipe_pesan' => 'text',
            'isi_pesan' => 'kata kunci rahasia orang lain',
        ]);

        $response = $this->actingAs($user)->getJson('/chat/search/messages?q=kata kunci');

        $response->assertOk();
        $this->assertCount(1, $response->json('data'));
        $this->assertSame($mine->id, $response->json('data.0.conversation_id'));
    }

    public function test_typing_requires_membership(): void
    {
        $member = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $outsider = User::factory()->create(['role' => User::ROLE_USER_INTERNAL]);
        $conversation = $this->conversationWith($member);

        $this->actingAs($outsider)
            ->postJson("/chat/{$conversation->id}/typing", ['typing' => true])
            ->assertForbidden();

        $this->actingAs($member)
            ->postJson("/chat/{$conversation->id}/typing", ['typing' => true])
            ->assertOk();
    }
}
