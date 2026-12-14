<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_screen_can_be_rendered(): void
    {
        $response = $this->get('/login');

        $response->assertStatus(200);
    }

    public function test_users_can_authenticate_using_the_login_screen(): void
    {
        $user = User::factory()->create();

        $response = $this->post('/login', [
            'email' => $user->email,
            'password' => 'password',
        ]);

        $this->assertAuthenticated();
        $response->assertRedirect(route('dashboard', absolute: false));
    }

    public function test_inactive_petugas_cannot_authenticate(): void
    {
        User::factory()->create([
            'username' => 'nonaktif',
            'password' => 'password123',
            'role' => User::ROLE_USER_INTERNAL,
            'status_aktif' => false,
        ]);

        $this->post('/login', [
            'login_type' => 'petugas',
            'username' => 'nonaktif',
            'password' => 'password123',
        ]);

        $this->assertGuest();
    }

    public function test_petugas_can_authenticate_with_short_password(): void
    {
        $user = User::factory()->create([
            'username' => 'igd',
            'password' => 'igd',
            'role' => User::ROLE_USER_INTERNAL,
        ]);

        $response = $this->post('/login', [
            'login_type' => 'petugas',
            'username' => 'igd',
            'password' => 'igd',
        ]);

        $this->assertAuthenticatedAs($user);
        $response->assertRedirect(route('chat.main', absolute: false));
    }

    public function test_users_can_not_authenticate_with_invalid_password(): void
    {
        $user = User::factory()->create();

        $this->post('/login', [
            'email' => $user->email,
            'password' => 'wrong-password',
        ]);

        $this->assertGuest();
    }

    public function test_users_can_logout(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/logout');

        $this->assertGuest();
        $response->assertRedirect('/');
    }
}
