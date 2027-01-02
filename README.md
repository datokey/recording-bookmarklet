# Ticket Prep

Alat bantu untuk menyiapkan payload tiket Zendesk dan mengisi form **New Ticket → General Ticket Form** lewat bookmarklet, tanpa ekstensi atau akses admin Zendesk. Pembuatan payload dan penyalinan dapat digunakan tanpa akun. Setelah login, tombol **Salin payload & simpan** menyalin payload sekaligus menyimpan case sebagai **RECORDED**. Login diperlukan untuk menyimpan case, melihat daftar case, dan statistik; setiap pengguna hanya melihat case miliknya sendiri. Semua komunikasi ke Supabase dilakukan oleh API backend.

## Berkas

```
index.html                 Entry HTML Vite (memuat /src/main.jsx)
src/main.jsx               Bootstrap React (BrowserRouter + AuthProvider)
src/App.jsx                Orkestrasi state: routing, case, statistik, toast, tema
src/auth/                  AuthProvider (status sesi) & route guard (Protected/PublicOnly)
src/components/            Komponen UI (Header, RecorderView, CasesView, StatisticsView, SettingsView, LoginView, RegisterView, ForgotPasswordView, ResetPasswordView, dll.)
src/lib/                   apiClient, payloadValidator, caseService, statisticsService
src/data/                  Opsi Zendesk (Case Origin, Detail Cases, snapshot nama merchant) & sumber bookmarklet
src/styles/app.css         Tampilan (token light/dark, komponen)
src/index.css              Import Tailwind CSS + stylesheet aplikasi
public/favicon.svg         Ikon
api/[...path].js           Vercel Function untuk semua rute /api/*
backend/                   Konfigurasi Supabase, sesi, reset kata sandi, middleware auth, service case/statistik
supabase/migrations/       Skema, RLS, trigger updated_at, tabel auth_sessions
vercel.json                Rewrite SPA untuk deployment Vercel
tests/                     Uji payload, statistik, dan helper backend
```

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # output ke dist/
npm run preview  # pratinjau build produksi
npm test         # uji payload validator & statistik
```

Integrasi Supabase dilakukan melalui API backend (`api/` + `backend/`). Konfigurasi server ada di `backend/.env` untuk lokal dan Environment Variables di Vercel; lihat `SUPABASE_SETUP.md`. Jangan memasukkan key ke frontend.

### Akses halaman

| Route | Akses |
| --- | --- |
| `/` | Publik — Case Recorder dan bookmarklet dapat dipakai tanpa akun. Tanpa login tombol hanya menyalin payload; setelah login tombol menyalin sekaligus menyimpan case sebagai RECORDED. |
| `/login`, `/register` | Publik; pengguna yang sudah login dialihkan ke `/`. |
| `/forgot-password` | Publik; meminta tautan reset kata sandi melalui email. |
| `/reset-password` | Publik; hanya dapat digunakan setelah membuka tautan reset yang valid dari email. |
| `/change-password` | Wajib login; pengguna dengan kata sandi sementara wajib mengganti kata sandi di sini sebelum memakai aplikasi. |
| `/cases`, `/statistics`, `/settings` | Wajib login; pengguna tanpa sesi dialihkan ke `/login`. |
| `/admin/members` | Hanya superadmin; untuk mengelola akun anggota (daftar, tambah dengan kata sandi sementara atau tetap, buat ulang tautan, nonaktifkan). |

Sesi login memakai cookie `HttpOnly` (`tp_session`) dan divalidasi di backend. Registrasi mendukung konfirmasi email Supabase dan tersedia alur lupa kata sandi. Template email kustom memproses token sepenuhnya di backend; template Reset Password bawaan Supabase juga didukung sebagai fallback melalui pertukaran refresh token di halaman root (lihat `SUPABASE_SETUP.md`).

Role pengguna (`superadmin` atau `member`, default `member`), status aktif, dan kewajiban ganti kata sandi disimpan di tabel server-side `public.user_profiles` dan selalu diverifikasi di backend. Superadmin hanya dapat mengelola akun anggota dan tidak dapat melihat case, statistik, atau data milik anggota lain; RLS `cases` tetap per pemilik. Pembuatan superadmin pertama dilakukan manual lewat SQL (lihat `SUPABASE_SETUP.md`).

Setelah kata sandi berhasil diatur ulang, semua sesi pengguna dicabut dan pengguna diminta masuk kembali dengan kata sandi baru. Tautan reset memiliki masa berlaku terbatas; bila kedaluwarsa atau sudah dipakai, pengguna dapat meminta tautan baru dari `/forgot-password`.

## 1. Pasang bookmarklet (sekali saja)

- **Cara utama:** seret tombol **Isi Tiket Zendesk** dari kartu *Bookmarklet* ke bilah bookmark Chrome. Jangan diklik di halaman aplikasi — klik biasa hanya menampilkan pengingat.
- **Cara alternatif:** klik **Salin kode bookmarklet**, lalu di Chrome buat bookmark baru (Ctrl+D), isi URL bookmark dengan kode yang tersalin.

Bookmarklet sudah berisi semuanya (loop yang menolak `Submit`/`Save`/`Stay`).

## 2. Isi formulir dan salin payload

1. Isi **PrivyID**, **NIK/Passport**, **Nomor HP**, dan **Email** (semuanya opsional — kosongkan jika tidak ada), **Nama Merchant** (wajib — pilih dari saran lookup Zendesk atau ketik persis seperti nama merchant di Zendesk, mis. `Bank BRI`), **Case Origin**, dan **Detail Cases**. Requester diisi otomatis dari Nama Merchant menjadi `Agen <Nama Merchant>`, mis. `Agen Bank BRI`.
2. **Outbound Ticket** terkunci ke `-`.
3. Status di kartu *Kirim ke Zendesk* mengikuti kondisi field dan akun: tanpa login **Belum siap disalin** → **Siap disalin** → **Payload sudah tersalin**; setelah login **Belum siap disalin & disimpan** → **Siap disalin & disimpan** → **Payload tersalin & case RECORDED**.
4. Klik tombol utama di kartu tersebut:
   - **Belum login:** tombol **Salin payload** hanya menyalin payload JSON ke clipboard. Tidak ada case yang disimpan dan tidak ada pengalihan ke halaman login. Toast menyebut Nama Merchant yang ikut tersalin, mis. `Payload tersalin untuk Nama Merchant "Bank BRI".`
   - **Sudah login:** tombol berubah menjadi **Salin payload & simpan**. Klik menyalin payload sekaligus menyimpan case ke Case Management dengan status **RECORDED** dan timestamp `recorded_at` dari server. Toast menyebut payload tersalin dan case tersimpan `RECORDED`.
5. Tombol **Simpan ke Case Management** tetap tersedia untuk user login dan selalu menyimpan case dengan status **PENDING**.

Jika Chrome menolak akses clipboard, aplikasi menampilkan dialog berisi payload yang sudah tersorot untuk disalin manual dengan Ctrl+C. Saat sudah login, penyimpanan case sebagai `RECORDED` tetap berjalan meskipun clipboard gagal diakses.

## 3. Isi tiket di Zendesk

1. Buka **New Ticket** dengan form **General Ticket Form** (`https://privy9414.zendesk.com/agent/tickets/new/1`).
2. Bila Chrome meminta izin clipboard, pilih **Allow**. Jika clipboard tidak terbaca, bookmarklet menampilkan kotak tempel manual.
3. Klik bookmark **Isi Tiket Zendesk** di bilah bookmark. Panel *Ringkasan pengisian tiket* muncul di kanan bawah.
4. Periksa baris demi baris, lengkapi field manual, lalu tekan **Submit** sendiri. Bookmarklet tidak pernah menekan Submit/Stay dan tidak menyimpan tiket.

### Yang diisi bookmarklet

| Field | Perilaku |
| --- | --- |
| PrivyID, NIK/Passport, Nomor HP | Diisi lewat input teks bila ada di payload. Jika kosong, dilewati. Jika sudah berisi nilai lain, **tidak ditimpa** dan ditandai kuning. |
| Email | Diisi bila ada di payload. Jika tidak ada, dilewati. Nilai lama tidak ditimpa. |
| Nama Merchant | Dicari di field lookup Zendesk lalu opsinya dipilih otomatis. Nilai lain yang sudah ada tidak ditimpa. Bila nama tidak ditemukan di hasil pencarian, baris ditandai merah dan field dibiarkan `-`. |
| Requester | Dicari di lookup user Zendesk dengan nama persis `Agen <Nama Merchant>`. Bookmarklet hanya memilih user yang sudah ada; tidak pernah membuat user baru lewat opsi `Add user`. Nilai lain yang sudah ada tidak ditimpa. Bila user tidak ditemukan, baris ditandai merah. |
| Case Origin | Dipilih dari daftar. Nilai lain yang sudah ada tidak ditimpa. |
| Outbound Ticket | Selalu dipastikan `-`, walaupun sebelumnya berisi nilai lain. |
| Detail Cases | Dipilih dari daftar. Nilai lain yang sudah ada tidak ditimpa. |
| Subject, Internal Note | Diisi dari Detail Cases setelah pilihan berhasil dipilih. Nilai yang sudah ada tidak ditimpa; Internal Note hanya diisi jika mode tersebut berhasil dipastikan. |
| Jenis Kasus, Jenis Log, Department | Diisi otomatis oleh Zendesk. Bookmarklet menunggu ±4 detik lalu melaporkan nilainya; baris kuning bila masih `-`. |

Field berikut **tidak disentuh**: Assignee, Followers, Tags, Public reply, Form, Priority, Notes, Approval status, JSM Ticket ID, Escalation to Jira.

### Warna baris di panel

- **Hijau (ok):** berhasil diisi, sudah sesuai, atau terisi otomatis oleh Zendesk.
- **Kuning (warn):** ada catatan — nilai lain dipertahankan atau auto-field belum terisi.
- **Merah (fail):** gagal/berhenti. Jika payload tidak valid atau Form bukan General Ticket Form, bookmarklet berhenti sebelum menyentuh field apa pun.
- **Abu (skip):** tidak diperiksa (misalnya auto-field saat Detail Cases tidak dipilih oleh bookmarklet, atau Nama Merchant/Requester pada payload versi lama).

Menutup panel atau mengklik ulang bookmarklet membatalkan proses yang sedang berjalan; hanya proses terbaru yang berlaku.

## 4. Setelah selesai

- Klik **Kosongkan clipboard** di aplikasi untuk menghapus payload dari clipboard.
- Klik **Bersihkan formulir** untuk mengosongkan input di aplikasi (tidak mengubah clipboard).

## Uji aman di Zendesk asli

Lakukan sekali di **New Ticket kosong** tanpa menekan Submit:

1. Isi formulir aplikasi dengan data uji (termasuk **Nama Merchant** yang benar-benar ada di Zendesk, mis. `Bank BRI`), salin payload.
2. Buka New Ticket bertipe General Ticket Form, klik bookmarklet, tunggu panel selesai.
3. Pastikan PrivyID, NIK/Passport, Nomor HP, Email, Nama Merchant, Requester (`Agen <Nama Merchant>`), Case Origin, Outbound Ticket (`-`), Detail Cases, Jenis Kasus, Jenis Log, dan Department sesuai.
4. Periksa Subject dan Internal Note, pastikan field manual (Tags, dll.) tidak berubah dan tiket belum tersimpan.
5. Tutup/abandon tiket uji tanpa Submit, lalu kosongkan clipboard.

### Catatan dan batasan

- **Nama Merchant** diisi lewat lookup pencarian Zendesk: bookmarklet mengetik nama merchant ke input lookup, menunggu hasil pencarian async, memilih opsi yang cocok persis (atau cocok tanpa beda huruf besar/kecil), lalu memverifikasi nilai yang terpilih. Bila tidak ada opsi yang cocok, menu ditutup dan baris dilaporkan merah beserta beberapa hasil yang terlihat.
- **Requester** diisi lewat lookup user Zendesk: bookmarklet mengetik `Agen <Nama Merchant>`, menunggu hasil pencarian async selesai, lalu hanya memilih user yang namanya cocok persis. Opsi `Add user` diabaikan sehingga tidak pernah membuat user baru. Bila user belum ada atau field sudah berisi user lain, baris ditandai merah/kuning dan tidak ditimpa.
- **Saran Nama Merchant** di aplikasi memakai snapshot 5.662 organisasi Zendesk dari `/api/v2/organizations.json` (diambil 2027-01-01, tanpa `-` dan nama berisi karakter HTML). Snapshot ada di `src/data/merchants.js`; perbarui berkala bila daftar organisasi Zendesk berubah.
- **Menunggu form siap (satu kali klik):** bookmarklet mem-poll DOM sampai field muncul dan aktif (tidak `aria-disabled`), menutup menu/popover yang tertinggal, membuka dropdown dengan urutan klik nyata (pointer + mouse) lalu fallback `click()` dan keyboard, menunggu daftar opsi yang dimuat async, serta mengulang buka + pilih hingga 3 kali dalam satu kali jalan. Ini mencegah kasus klik pertama gagal pada Case Origin/Detail Cases saat form Zendesk belum selesai dirender.
- **Jenis Kasus, Jenis Log, Department** sepenuhnya diisi Zendesk setelah Detail Cases dipilih; bookmarklet hanya menunggu dan melaporkan.
- **Detail Cases** berisi 170 pilihan unik dari Zendesk. Satu entri duplikat di Zendesk (`Apa Itu Sertifikat Elektronik`) disimpan sekali dan bookmarklet memilih kemunculan pertama.
- Bookmarklet bergantung pada struktur DOM Zendesk saat ini (label, `data-garden-id`, `role`). Bila Zendesk mengubah markup, panel akan melaporkan field tidak ditemukan — tidak ada yang diisi sembarangan.
- **Payload lama** dengan `schemaVersion: 2` (tanpa `merchant`/`requester`) tetap diterima; baris Nama Merchant dan Requester ditandai abu dan lookup tidak disentuh. Payload `schemaVersion: 3` tetap diterima; Requester diturunkan dari Nama Merchant dan dicari di lookup. Payload baru memakai `schemaVersion: 4` dengan field `requester` wajib sama dengan `Agen <Nama Merchant>`.
- Setelah memperbarui aplikasi, salin ulang bookmarklet dari kartu *Bookmarklet* ke bilah bookmark Chrome agar mendukung payload `schemaVersion: 4` dan pengisian Requester.

### Menyesuaikan selector Nama Merchant

Selector lookup Nama Merchant dikumpulkan di satu blok `MERCHANT` di bagian atas `src/data/bookmarklet.js` agar mudah diubah:

```js
var MERCHANT = {
  fieldSelector: '[data-test-id="lookup-relationship-field"]',
  label: 'Nama Merchant',
  triggerSelector: '[data-garden-id="dropdowns.combobox.trigger"]',
  inputSelector: 'input[role="combobox"][data-garden-id="dropdowns.combobox.input"]',
  searchTimeoutMs: 1600,
  settleMs: 450
};
```

- `fieldSelector` mencari pembungkus field lookup; field tetap dicocokkan lewat label `Nama Merchant`. Bila selector ini tidak cocok, bookmarklet mencadangkan pencarian semua field combobox Garden berlabel `Nama Merchant`.
- `triggerSelector` adalah elemen yang menampilkan nilai terpilih (`-` saat kosong), `inputSelector` adalah input pencarian tempat nama diketik.
- `searchTimeoutMs` adalah batas tunggu hasil pencarian untuk tiap percobaan (bookmarklet mencoba beberapa cara membuka lookup), `settleMs` adalah lama hasil dianggap final jika tidak berubah.
- Field Requester memakai konfigurasi terpisah `REQUESTER` di dekat `MERCHANT` dengan pola selector yang sama (`fieldSelector: '[data-test-id="ticket-system-field-requester"]'`, `label: 'Requester'`).
- Setelah mengubah nilai di atas, buka ulang aplikasi (dev server) dan salin bookmarklet ke bilah bookmark Chrome.

## Format payload

```json
{
  "app": "ticket-prep",
  "schemaVersion": 4,
  "fields": {
    "privyId": "P-12345678",
    "nik": "3201010101010001",
    "phone": "081234567890",
    "email": "budi@contoh.co.id",
    "merchant": "Bank BRI",
    "requester": "Agen Bank BRI",
    "caseOrigin": "Customer Care",
    "outboundTicket": "-",
    "detailCases": "Lupa Password"
  }
}
```

- `privyId`, `nik`, `phone`, dan `email` dihilangkan jika kosong (opsional).
- `merchant` wajib diisi pada payload `schemaVersion: 3`/`4` dan tidak boleh hanya berisi `-`; spasi ganda/tepi dirapikan sebelum dicari.
- `requester` wajib ada pada payload `schemaVersion: 4` dan harus sama persis dengan `Agen ` diikuti `merchant` yang sudah dirapikan. Payload `schemaVersion: 2` dan `3` tetap diterima sebagai payload lama.
- Bookmarklet menolak payload dengan penanda `app`/`schemaVersion` salah, field wajib kosong (Detail Cases/Nama Merchant/Requester), field asing, tipe field opsional salah, email tidak valid, Case Origin asing, Detail Cases tidak ada di daftar, Requester tidak cocok dengan Nama Merchant, atau `outboundTicket` bukan `-`.
- Clipboard dapat menyimpan data pribadi sampai dikosongkan.
