# Konfigurasi Supabase backend

Frontend tidak terhubung langsung ke Supabase. Semua autentikasi, penyimpanan case, dan statistik diproses oleh API backend di folder `api/` (Vercel Functions) dengan logika di `backend/`.

## 1. Variabel lingkungan

Isi variabel berikut di **Vercel → Project Settings → Environment Variables** (produksi) dan di `backend/.env` untuk pengembangan lokal (lihat `backend/.env.example`):

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `SUPABASE_URL` | Ya | Project URL dari Supabase (Connect / Project Settings → API). |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Service role key (rahasia). Hanya dipakai server untuk tabel sesi. |
| `SUPABASE_ANON_KEY` | Disarankan | Anon/publishable key untuk operasi auth (signIn/signUp/refresh). Bila kosong, backend memakai service role key sebagai fallback. |
| `APP_URL` | Disarankan | URL publik aplikasi, mis. `https://ticket-prep.vercel.app`. Dipakai untuk tautan konfirmasi email dan reset kata sandi. |
| `SESSION_TTL_DAYS` | Tidak | Lama sesi login dalam hari, default `7`. |
| `ALLOWED_ORIGINS` | Tidak | Origin tambahan untuk request pengubah data, dipisahkan koma. |

Jangan pernah memasukkan key ini ke frontend atau commit file `.env`. File `.env` sudah di-ignore oleh git.

## 2. Migrasi database

Cara tercepat: buka **Supabase Dashboard → SQL Editor**, tempel seluruh isi `supabase/setup.sql`, lalu klik **Run**. File itu berisi seluruh migrasi berurutan ditambah `notify pgrst, 'reload schema';` agar tabel langsung terbaca API.

Alternatif lewat CLI: isi `SUPABASE_ACCESS_TOKEN` (Personal Access Token dari https://supabase.com/dashboard/account/tokens) di `backend/.env`, jalankan `npm run db:setup`, lalu hapus token tersebut.

Migrasi individual di `supabase/migrations/` secara berurutan, termasuk migrasi baru:

- `20261231000004_auth_sessions.sql` - tabel `auth_sessions` untuk sesi login server-side. Tabel ini hanya diakses backend dengan service role dan tidak memiliki policy untuk anon/authenticated.
- `20270102000001_user_profiles.sql` - tabel `user_profiles` (role, status aktif, wajib ganti kata sandi), trigger sinkronisasi dari `auth.users`, dan tabel audit `admin_audit_log`. Tabel-tabel ini hanya diakses backend dengan service role; tidak ada policy untuk anon/authenticated.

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

## 4. Reset kata sandi (lupa kata sandi)

Fitur lupa kata sandi memakai recovery token Supabase. Ada dua bentuk tautan email yang didukung:

- **Template kustom (disarankan)**: tautan email membawa `token_hash` ke endpoint backend sehingga token tidak pernah dibaca JavaScript halaman.
- **Template default Supabase**: tautan mengarah ke Supabase Verify lalu me-redirect ke Site URL dengan token di fragmen URL. Aplikasi menukar refresh token ke endpoint backend `POST /api/auth/reset-password/exchange`, menghapus token dari URL, lalu lanjut ke `/reset-password`. Mode fallback ini memproses token di browser; gunakan template kustom untuk keamanan terbaik.

Alur umum:

1. Pengguna meminta tautan reset di `/forgot-password`.
2. Backend mengirim email reset melalui Supabase. Respons selalu generik agar keberadaan sebuah email tidak bocor.
3. Saat tautan dibuka, backend memverifikasi token (langsung lewat `token_hash`, atau lewat pertukaran refresh token pada mode fallback), lalu menyimpan sesi recovery di cookie `HttpOnly` `tp_reset` yang berumur pendek (15 menit) dan mengarahkan pengguna ke `/reset-password`.
4. Setelah kata sandi baru disimpan, backend mencabut sesi Supabase pengguna, menghapus sesi aplikasi di `auth_sessions`, serta menghapus cookie `tp_reset` dan `tp_session`. Pengguna diminta masuk kembali.

Wajib mengatur Supabase Dashboard:

- **Authentication → URL Configuration → Site URL**: isi dengan URL publik aplikasi (`APP_URL`).
- **Authentication → URL Configuration → Redirect URLs**: tambahkan `${APP_URL}/api/auth/reset-password/confirm` (dan URL preview/deployment lain bila dipakai).
- **Authentication → Email Templates → Reset Password**: ganti tautan menjadi:

```html
<a href="{{ .SiteURL }}/api/auth/reset-password/confirm?token_hash={{ .TokenHash }}&type=recovery">Atur ulang kata sandi</a>
```

Gunakan `{{ .SiteURL }}` seperti di atas agar tujuan tautan tidak bergantung pada nilai `redirectTo`.

Jika template dibiarkan memakai `{{ .ConfirmationURL }}`, tautan akan mengarah ke `https://<project>.supabase.co/auth/v1/verify`, lalu setelah verifikasi Supabase me-redirect ke Site URL (root aplikasi) dengan `#access_token=...&refresh_token=...&type=recovery`. Karena Site URL selalu diizinkan Supabase sebagai tujuan redirect, alur fallback ini tetap berjalan meskipun `Redirect URLs` belum diisi. Untuk mode template kustom, `Redirect URLs` di atas tetap diperlukan.

- **Authentication → Rate Limits**: atur batas pengiriman email reset sesuai kebutuhan.
- **Authentication → Email**: gunakan SMTP kustom untuk produksi agar pengiriman email reset andal. SMTP bawaan Supabase memiliki batas pengiriman yang ketat.

Tidak ada variabel lingkungan baru yang wajib diisi. Reset kata sandi memakai `SUPABASE_URL`, `SUPABASE_ANON_KEY` (atau fallback service role), `SUPABASE_SERVICE_ROLE_KEY`, dan `APP_URL` yang sudah ada.

Catatan: bila `auth_sessions` belum dibuat dan login memakai fallback cookie terenkripsi, pencabutan sesi setelah reset mengandalkan pencabutan refresh token di Supabase. Access token lama pada fallback cookie masih dapat diterima backend sampai kedaluwarsa (default sekitar 1 jam). Jalankan migrasi `auth_sessions` agar sesi login dapat dicabut langsung dari server.

## 5. Superadmin dan manajemen anggota

Fitur kelola anggota hanya tersedia untuk akun dengan role `superadmin`. Semua akun lain otomatis berrole `member`. Pendaftaran publik tetap aktif dan akun baru otomatis aktif sebagai anggota.

### Membuat superadmin pertama (manual)

Tidak ada endpoint atau UI untuk menaikkan role menjadi superadmin. Setelah migrasi `user_profiles` dijalankan:

1. Buat akun superadmin lewat Supabase Dashboard (Authentication → Users → Add user) atau daftar biasa di aplikasi, lalu konfirmasi emailnya.
2. Jalankan SQL berikut di Supabase Dashboard → SQL Editor dengan mengganti email tujuan:

```sql
insert into public.user_profiles (user_id, email, role, is_active, must_change_password)
select id, coalesce(email, ''), 'superadmin', true, false
from auth.users
where lower(email) = lower('admin@example.com')
on conflict (user_id) do update
  set role = 'superadmin',
      is_active = true,
      must_change_password = false;
```

Pastikan query mengenai tepat satu baris. Hanya SQL manual dengan akses database (atau service role backend) yang dapat mengubah role; RLS dan `revoke` memastikan client `anon`/`authenticated` tidak dapat membaca atau mengubah tabel profil.

### Perilaku manajemen anggota

- Superadmin membuka `/admin/members` untuk melihat daftar anggota (dengan pencarian dan pagination), menambah anggota, membuat ulang tautan atur kata sandi, dan menonaktifkan anggota.
- Menambah anggota membuat akun Supabase langsung terkonfirmasi (`email_confirm: true`) dengan kata sandi dari server atau isian superadmin (minimal 8 karakter). Superadmin dapat memilih jenis kata sandi: **sementara** (`must_change_password = true`, wajib diganti saat login pertama) atau **tetap** (`must_change_password = false`, langsung berlaku tanpa kewajiban ganti). Kata sandi ditampilkan sekali di dialog dan tidak disimpan di database aplikasi maupun log.
- Untuk anggota dengan kata sandi sementara, sampai diganti endpoint selain `GET /api/auth/me`, `POST /api/auth/change-password`, dan `POST /api/auth/logout` ditolak backend. Setelah diganti, semua sesi dicabut dan pengguna login ulang. Anggota dengan kata sandi tetap langsung dapat memakai aplikasi setelah login.
- **Buat ulang tautan** membuat tautan recovery sekali pakai lewat `generateLink` dan menampilkannya sekali di dialog; tautan tidak dikirim lewat email Supabase sehingga tetap dapat dipakai saat email terkena rate limit.
- Menonaktifkan anggota mencabut seluruh sesi dan membuat login berikutnya ditolak. Superadmin tidak dapat dinonaktifkan, dan hard delete anggota tidak disediakan karena `cases.user_id` memakai `on delete cascade`.
- Superadmin tidak dapat melihat case, statistik, atau data lain milik anggota. RLS `cases` tetap per pemilik dan endpoint `/api/cases` serta `/api/statistics` selalu memakai identitas sesi pengguna.
- Semua aksi admin dicatat best-effort ke `public.admin_audit_log` (aktor, aksi, target, metadata).

Tidak ada variabel lingkungan baru yang wajib diisi.

## 6. Menjalankan lokal

- `npm run dev` di root menjalankan frontend Vite sekaligus API `/api/*` lewat middleware Vite; tidak perlu server terpisah.
- `npm run build` menghasilkan `dist/` untuk deployment.
- `npm test` menjalankan pengujian frontend dan helper backend.

Saat menguji email reset di lokal, isi `APP_URL=http://localhost:5173` di `backend/.env` dan pastikan URL tersebut juga diizinkan di konfigurasi URL Supabase.

## 7. Deployment Vercel

1. Hubungkan repositori ke Vercel (framework terdeteksi sebagai Vite).
2. Isi Environment Variables di atas.
3. Deploy. `vercel.json` mengatur fallback SPA sehingga `/cases`, `/statistics`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/change-password`, dan `/admin/members` dapat dibuka langsung. Fungsi API tersedia di `api/[...path].js` untuk semua rute `/api/*`.
4. Pastikan URL deployment memakai HTTPS agar cookie `Secure` terkirim.

## Keamanan

- Cookie sesi `tp_session` bersifat `HttpOnly`, `SameSite=Lax`, dan `Secure` di HTTPS. Browser hanya menyimpan token acak; database menyimpan hash SHA-256 token tersebut beserta token Supabase.
- Service role memiliki hak istimewa dan dapat melewati RLS. Data case dan statistik tetap diakses dengan client yang bertindak sebagai pengguna (access token Supabase) sehingga RLS `cases_*_own` tetap berlaku, ditambah filter `user_id` di backend.
- Request pengubah data dari origin lain ditolak (pemeriksaan origin + SameSite).
- Cookie reset `tp_reset` hanya berlaku di path `/api/auth/reset-password`, berumur 15 menit, `HttpOnly`, `SameSite=Lax`, dan `Secure` di HTTPS. Isinya dienkripsi AES-256-GCM dengan kunci turunan terpisah dari cookie sesi login sehingga tidak dapat dipakai sebagai sesi login. Dengan template email kustom, token reset tidak pernah dibaca oleh JavaScript halaman. Pada fallback template default, token berada di fragmen URL root aplikasi, langsung dihapus dari URL dan ditukar ke backend menjadi cookie `HttpOnly`; karena itu template kustom tetap disarankan.
- Permintaan reset selalu mengembalikan respons yang sama untuk email terdaftar maupun tidak terdaftar. Rate limit mengikuti pengaturan Supabase.
- Otorisasi superadmin selalu diverifikasi di backend melalui profil server-side `public.user_profiles`; role tidak disimpan di `user_metadata`, `localStorage`, atau dipercaya dari frontend. Pemeriksaan role, status aktif, dan kewajiban ganti kata sandi dilakukan ulang pada setiap request. Tabel `user_profiles` dan `admin_audit_log` tidak dapat diakses `anon`/`authenticated`.
