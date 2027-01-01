# Brief Klip Ungu — paket Render

Aplikasi mandiri: tempel link brief konten.com, sistem membaca syarat + materi di dalamnya,
lalu membuat minimal 3 klip berbeda (hook, subtitle, caption, hashtag, perkiraan FYP).
Pemilik membuat tautan pengguna masa aktif 1 jam (masa coba), 7, 30, 90, atau 365 hari.
Hitung mundur mulai sejak tautan dibuat, lalu mati otomatis. Satu tautan terikat HP pertama.

## Cara pasang di Render (gratis)

1. Buka dashboard.render.com, masuk akun kamu.
2. Tekan **New +** lalu **Web Service**.
3. Pilih cara unggah dari GitHub: buat repo baru, unggah semua isi folder ini ke repo itu,
   lalu hubungkan repo-nya ke Render. (Render gratis tidak menerima unggah zip langsung.)
4. Isi:
   - Runtime: **Node**
   - Build Command: `pip install --user yt-dlp || true`
   - Start Command: `node server.js`
   - Instance Type: **Free**
5. Di bagian **Environment Variables** isi:
   - `ADMIN_USERNAME` = nama pengguna pemilik (bebas, contoh: admin)
   - `ADMIN_PASSWORD` = kata sandi kuat pilihanmu (jangan kirim ke siapa pun)
   - `SESSION_SECRET` = teks acak panjang bebas
   - `KONTEN_COOKIE` = (opsional, lihat batas di bawah)
6. Tekan **Create Web Service**, tunggu sampai statusnya Live.
7. Alamat aplikasimu jadi `https://nama-kamu.onrender.com` — itu link publiknya,
   bisa dibuka siapa saja di Chrome tanpa akun Muse.
8. Buka alamat itu, masuk sebagai pemilik di bagian **Pengaturan pemilik**,
   buat tautan pengguna (pilih 1 jam untuk masa coba), kirim tautannya ke pengguna.

Kalau repo berisi file `render.yaml`, Render juga bisa memakai **New + > Blueprint**
dan memilih repo itu; pengaturan di atas terisi otomatis, kamu tinggal mengisi
`ADMIN_USERNAME`, `ADMIN_PASSWORD`, dan `KONTEN_COOKIE` bila perlu.

## Batas jujur paket gratis

- Server gratis Render tidur setelah 15 menit tidak dibuka; pembuka pertama
  menunggu sekitar 1 menit.
- Berkas klip dan database tersimpan di disk sementara server gratis.
  Saat server tidur/restart, berkas bisa hilang. Untuk jualan jangka panjang
  perlu disk/database berbayar.
- Brief konten.com terkunci login. Agar sistem bisa membaca brief dari link saja,
  pemilik perlu mengisi `KONTEN_COOKIE` dengan cookie sesi akun konten.com
  khusus server. Tanpa itu, brief terkunci akan gagal dibaca dan aplikasi
  menampilkan pesan sebabnya. Jangan pakai akun utama; buat akun khusus,
  dan jangan kirim cookie/kata sandi ke siapa pun.
- Mesin edit memakai ffmpeg + yt-dlp di server. Materi dari platform yang
  memblokir unduhan (sebagian Facebook/Instagram/TikTok) bisa gagal diambil;
  aplikasi melaporkan sebabnya, tidak mengarang hasil.
- Subtitle dibuat dari teks brief; transkrip ucapan otomatis (karaoke kata
  per kata dari suara) belum termasuk di paket mandiri ini.
- Perkiraan FYP adalah perkiraan, bukan jaminan.

## Jalan lokal (untuk tes)

```bash
ADMIN_USERNAME=admin ADMIN_PASSWORD=tes123 SESSION_SECRET=acak node server.js
# buka http://localhost:3000
```
