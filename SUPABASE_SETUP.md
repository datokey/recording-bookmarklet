# Konfigurasi Supabase backend

Frontend tidak terhubung langsung ke Supabase. Semua autentikasi, penyimpanan case, dan statistik diproses oleh API backend di folder `api/` (Vercel Functions) dengan logika di `backend/`.

## 1. Variabel lingkungan

Isi variabel berikut di **Vercel → Project Settings → Environment Variables** (produksi) dan di `backend/.env` untuk pengembangan lokal (lihat `backend/.env.example`):

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `SUPABASE_URL` | Ya | Project URL dari Supabase (Connect / Project Settings → API). |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Service role key (rahasia). Hanya dipakai server untuk tabel sesi. |
| `SUPABASE_ANON_KEY` | Disarankan | Anon/publishable key untuk operasi auth (signIn/signUp/refresh). Bila kosong, backend memakai service role key sebagai fallback. |
| `APP_URL` | Disarankan | URL publik aplikasi, mis. `https://ticket-prep.vercel.app`. Dipakai untuk tautan konfirmasi email. |
| `SESSION_TTL_DAYS` | Tidak | Lama sesi login dalam hari, default `7`. |
| `ALLOWED_ORIGINS` | Tidak | Origin tambahan untuk request pengubah data, dipisahkan koma. |

Jangan pernah memasukkan key ini ke frontend atau commit file `.env`. File `.env` sudah di-ignore oleh git.

## 2. Migrasi database

Cara tercepat: buka **Supabase Dashboard → SQL Editor**, tempel seluruh isi `supabase/setup.sql`, lalu klik **Run**. File itu berisi seluruh migrasi berurutan ditambah `notify pgrst, 'reload schema';` agar tabel langsung terbaca API.

Alternatif lewat CLI: isi `SUPABASE_ACCESS_TOKEN` (Personal Access Token dari https://supabase.com/dashboard/account/tokens) di `backend/.env`, jalankan `npm run db:setup`, lalu hapus token tersebut.

Migrasi individual di `supabase/migrations/` secara berurutan, termasuk migrasi baru:

- `20261231000004_auth_sessions.sql` — tabel `auth_sessions` untuk sesi login server-side. Tabel ini hanya diakses backend dengan service role dan tidak memiliki policy untuk anon/authenticated.

Bila tabel `auth_sessions` belum dibuat, backend tetap dapat login dengan fallback cookie sesi terenkripsi (AES-256-GCM, `HttpOnly`, `SameSite=Lax`). Fallback ini hanya menyelamatkan autentikasi; tabel `cases` dan view statistik tetap wajib dibuat lewat migrasi agar fitur penyimpanan case dan statistik berfungsi. Setelah migrasi dijalankan, sesi baru otomatis disimpan di tabel `auth_sessions`. Variabel opsional `SESSION_SECRET` dapat diisi untuk kunci enkripsi cookie fallback (default: diturunkan dari `SUPABASE_SERVICE_ROLE_KEY`).

## 3. Konfirmasi email (opsional, disarankan)

Saat pengguna mendaftar, Supabase mengirim email konfirmasi. Ada dua cara yang didukung:

**A. Template email kustom (token tidak pernah menyentuh JavaScript browser)**

Di Supabase → Authentication → Email Templates → Confirm signup, ganti tautan menjadi:

```html
<a href="{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=email">Konfirmasi akun</a>
```

Pastikan **Site URL** di Supabase mengarah ke URL aplikasi Anda (mis. `https://ticket-prep.vercel.app`). Backend akan memverifikasi token dan langsung membuat sesi cookie HttpOnly, lalu mengarahkan ke `/`.

**B. Template default**

Backend sudah menangani fallback: tautan default diarahkan ke `/api/auth/confirm` lalu diteruskan ke `/login`, dan halaman login menukar token sekali pakai dari fragmen URL menjadi sesi cookie HttpOnly lalu membersihkan URL. Cara A lebih disarankan karena token tidak pernah diproses oleh JavaScript browser.

Jika konfirmasi email dinonaktifkan di Supabase, pendaftaran langsung membuat sesi tanpa langkah konfirmasi.

## 4. Menjalankan lokal

- `npm run dev` di root menjalankan frontend Vite sekaligus API `/api/*` lewat middleware Vite; tidak perlu server terpisah.
- `npm run build` menghasilkan `dist/` untuk deployment.
- `npm test` menjalankan pengujian frontend dan helper backend.

## 5. Deployment Vercel

1. Hubungkan repositori ke Vercel (framework terdeteksi sebagai Vite).
2. Isi Environment Variables di atas.
3. Deploy. `vercel.json` mengatur fallback SPA sehingga `/cases`, `/statistics`, `/login`, `/register` dapat dibuka langsung. Fungsi API tersedia di `api/[...path].js` untuk semua rute `/api/*`.
4. Pastikan URL deployment memakai HTTPS agar cookie `Secure` terkirim.

## Keamanan

- Cookie sesi `tp_session` bersifat `HttpOnly`, `SameSite=Lax`, dan `Secure` di HTTPS. Browser hanya menyimpan token acak; database menyimpan hash SHA-256 token tersebut beserta token Supabase.
- Service role memiliki hak istimewa dan dapat melewati RLS. Data case dan statistik tetap diakses dengan client yang bertindak sebagai pengguna (access token Supabase) sehingga RLS `cases_*_own` tetap berlaku, ditambah filter `user_id` di backend.
- Request pengubah data dari origin lain ditolak (pemeriksaan origin + SameSite).
