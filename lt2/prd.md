# Product Requirements Document (PRD)
## Laksha Tuah Photo Contest — Event Management & Auto-Design System

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Nama Produk** | Laksha Tuah Photo Contest Studio (WebApp) |
| **Brand / Klien** | Laksha Tuah Photo Contest (`@lakshaphotocontest`) |
| **Versi Dokumen** | v1.0 (Production Blueprint) |
| **Target Pengguna** | Owner (Super Admin), Admin Operasional, Calon Peserta / Publik |
| **Fokus Utama** | Multi-Event Management, 3-Role RBAC, Custom Template Builder, HTML5 Canvas Auto-Generator, & Coupon Retention Engine |

---

## 1. Latar Belakang & Tujuan Produk

### 1.1 Masalah Operasional Saat Ini
Penyelenggaraan *Laksha Tuah Photo Contest* melibatkan alur kerja berulang yang padat secara visual dan administratif di setiap seri event:
1. **Input Pendaftaran Manual:** Admin harus mencatat biodata, mengecek bukti bayar, mengklasifikasikan usia (*Baby* vs *Kids*), dan menerbitkan nomor peserta secara manual dari WhatsApp/DM Instagram.
2. **Produksi Desain Berulang:** Admin harus mengedit satu per satu foto peserta ke dalam *frame* postingan, membuat bingkai pemenang individu, menyusun kolase *grid* 20 foto untuk *Golden Ticket* dan *Juara Tambahan*, merender *E-Sertifikat*, serta menyesuaikan ukuran stiker cetak piala (1 kaki, 2 kaki, dan 4 kaki).
3. **Pelacakan Histori & Klaim Kupon:** Pemenang *Golden Ticket (Free 3 Photo)* dan *Voucher Rp 10.000* dari event sebelumnya perlu divalidasi saat mendaftar ulang, serta pemenang *Best of the Best* wajib menjalani masa jeda (*cooldown*) minimal 3x event sebelum mendaftar kembali.

### 1.2 Tujuan Sistem
Membangun aplikasi web terpadu yang mendigitalkan seluruh siklus hidup (*lifecycle*) lomba foto dari pendaftaran hingga pasca-acara dengan tiga pilar utama:
1. **Self-Service & Hybrid Intake:** Calon peserta dapat mendaftar dan mengklaim kupon secara mandiri melalui portal web, sementara admin tetap memiliki formulir input cepat untuk pendaftar yang masuk melalui WhatsApp/DM.
2. **Owner-Controlled Template Engine:** *Owner* memiliki otoritas penuh untuk merancang dan mengatur koordinat tata letak desain (*template*) tanpa bergantung pada desainer eksternal atau perubahan kode.
3. **One-Click Asset Generation:** Admin dapat mengunduh seluruh aset siap unggah (*feed* Instagram) dan aset siap cetak (stiker piala & piagam) secara otomatis dalam satu klik.

---

## 2. Hak Akses Pengguna (Role-Based Access Control / RBAC)

Sistem membagi akses menjadi **3 peran utama** dengan batasan otoritas sebagai berikut:

| Modul & Fitur | Calon Peserta (Publik) | Admin | Owner (Otoritas Tertinggi) |
| :--- | :---: | :---: | :---: |
| **Portal Pendaftaran Mandiri & Upload Foto** | ✅ | ✅ (Input via WA/DM) | ✅ |
| **Validasi & Klaim Mandiri Golden Ticket / Voucher** | ✅ | ✅ | ✅ |
| **Cek Status Pendaftaran, Nomor Peserta & Galeri** | ✅ | ✅ | ✅ |
| **Unduh E-Sertifikat Pemenang (Publik)** | ✅ (Setelah Rilis) | ✅ | ✅ |
| **Antrean Verifikasi Pembayaran & Kurasi Foto** | ❌ | ✅ | ✅ |
| **Generate & Download Frame Peserta + Copy Caption** | ❌ | ✅ | ✅ |
| **Generate & Download Aset Pemenang, Grid 20, & Stiker Piala** | ❌ | ✅ | ✅ |
| **Manajemen Pengiriman Piala & Input Resi Ekspedisi** | ❌ | ✅ | ✅ |
| **Manajemen Seri Event (Create/Edit/Open/Close Event)** | ❌ | ❌ | ✅ |
| **Visual Template Designer (Atur Overlay & Koordinat Canvas)** | ❌ | ❌ | ✅ |
| **Panel Penjurian & Penetapan Semua Kategori Pemenang** | ❌ | ❌ | ✅ |
| **Manajemen Akun Admin, Audit Log & Rekap Keuangan** | ❌ | ❌ | ✅ |

---

## 3. Spesifikasi Fungsional (Functional Requirements)

### 3.1 Modul A: Portal Calon Peserta & Publik (`Public Portal`)

#### FR-01: Pendaftaran Mandiri (*Self-Service Registration*)
* **Pemilihan Seri Event:** Menampilkan informasi event yang berstatus `OPEN`, meliputi tema lomba, tanggal penutupan, tanggal pengumuman, syarat lomba (7 poin), dan kriteria penilaian (12 poin).
* **Formulir Biodata Anak:**
  * Nama Lengkap Anak (*Text, Required*)
  * Tanggal Lahir / Usia (*Date/Number, Required*) $\rightarrow$ Sistem otomatis mengklasifikasikan ke kategori **Baby** ($0 - 2,5\text{ tahun}$) atau **Kids** ($2,6 - 13\text{ tahun}$).
  * Domisili / Kota (*Text, Required*)
  * Akun Instagram Orang Tua / Anak (*Text, Required, format `@username`*)
  * Nomor WhatsApp Aktif (*Numeric, Required*)
* **Deteksi Otomatis Aturan *Cooldown* (Jeda 3x Event):**
  * Saat nama anak atau akun IG diinput, sistem memeriksa tabel histori pemenang. Jika anak pernah meraih predikat **Best of the Best** dan selisih seri event saat ini $< 3$, sistem menampilkan peringatan aturan dan memblokir pendaftaran reguler.
* **Pemilihan Paket Pendaftaran:**
  * **Paket Reguler:** 1 Foto (`Rp 20.000`), 3 Foto (`Rp 30.000`), 6 Foto (`Rp 50.000`).
  * **Paket Promo Anti Zonk** *(opsional, tampil jika diaktifkan Owner pada event tersebut)*: 10 Foto + Piala 1 Kaki (`Rp 100.000`, *Free Ongkir Pulau Jawa*) atau 10 Foto + Piala 2 Kaki (`Rp 185.000`, *Free Ongkir Pulau Jawa*).

#### FR-02: Klaim Kupon Retensi Mandiri (*Golden Ticket & Voucher*)
* Sebelum mengunggah bukti transfer, peserta dapat memasukkan **Kode Kupon** atau **Akun IG Terdaftar** dari event sebelumnya.
* Sistem memvalidasi status kupon di tabel `coupons`:
  * **Golden Ticket (`FREE_3_PHOTO`):** Jika valid dan belum terpakai, biaya paket 3 foto otomatis menjadi `Rp 0` dan peserta dapat langsung mengirim form tanpa bukti transfer.
  * **Voucher Diskon (`VOUCHER_10K`):** Jika valid dan belum terpakai, total tagihan otomatis berkurang `Rp 10.000` (misal: paket 3 foto dari `Rp 30.000` menjadi `Rp 20.000`).
* Setelah pendaftaran dikirim, status kupon berubah menjadi `LOCKED` (dan menjadi `REDEEMED` saat admin melakukan *approve*).

#### FR-03: Upload Berkas & Bukti Pembayaran
* Mendukung unggah multi-foto sesuai kuota paket yang dipilih (`JPG/PNG/WEBP`, maks. `10 MB` per foto) dengan validasi sisi klien (*client-side image preview* dan peringatan larangan foto AI/stiker/kolase).
* Unggah bukti transfer pembayaran (wajib jika total tagihan $> \text{Rp } 0$).

#### FR-04: Pelacakan Status & Galeri Publik
* Halaman pencarian berdasarkan **Nomor WhatsApp**, **Akun IG**, atau **Nomor Peserta** untuk melihat status verifikasi (`Menunggu Verifikasi`, `Terdaftar - No. Peserta #XXX`, atau `Ditolak beserta alasan`).
* Halaman galeri peserta per kategori (*Baby* & *Kids*) serta halaman pengumuman pemenang resmi di mana pemenang dapat mengunduh **E-Sertifikat** resolusi tinggi secara mandiri.

---

### 3.2 Modul B: Dashboard Operasional Admin (`Admin Workspace`)

#### FR-05: Antrean Verifikasi & Input Manual (Hybrid Intake)
* **Antrean Verifikasi:** Menampilkan daftar pendaftar baru dari portal web lengkap dengan pratinjau foto peserta, bukti transfer, status klaim kupon, dan kategori usia.
* **Input Manual (Jalur WA/DM):** Formulir cepat bagi admin untuk mendaftarkan peserta yang mengirim berkas melalui chat WhatsApp atau DM Instagram.
* **Penomoran Peserta Tunggal (1 Pendaftar = 1 Nomor):**
  * Saat admin menekan tombol **Approve**, sistem otomatis menerbitkan **1 Nomor Peserta unik** berurutan per event (misal: `001`, `002`, `003`) yang terikat pada profil anak.
  * Jika peserta mengambil paket 3, 6, atau 10 foto, seluruh foto tersebut memiliki **Nomor Peserta yang sama** (dibedakan di sistem dengan indeks sub-foto `001-A`, `001-B`, dst.).

#### FR-06: One-Click Participant Asset & Caption Generator
* Untuk setiap peserta yang sudah berstatus `APPROVED`, admin dapat langsung:
  1. **Download Framed Photos (ZIP / Individual PNG):** Sistem merender seluruh foto peserta ke dalam *Frame Peserta* resmi dengan nama anak, kategori, dan nomor peserta yang sudah terpasang otomatis.
  2. **Copy Standard IG Caption:** Tombol satu klik untuk menyalin *caption* Instagram baku berisi Nomor Peserta, Kategori, Nama Anak, Usia, Domisili, Akun IG, dan ajakan *like/komen*.
  3. **Tandai Sudah Diposting (`Mark as Posted`):** Penanda operasional agar tidak terjadi unggahan ganda di feed Instagram.

#### FR-07: Generator Aset Pemenang & Logistik Hadiah
* Setelah *Owner* mengunci hasil penjurian, admin membuka tab **Winner Assets & Fulfillment** untuk:
  1. **Batch Download Poster Pemenang Individu:** Mengunduh seluruh poster bingkai pemenang kategori utama (*Best of the Best*, *Juara Umum*, *Juara Harapan*, *Juara Favorite*, *Best Popular*) dan *Lucky Winners* Giveaway Piala.
  2. **Generate Poster Grid 20 Foto:** Sistem otomatis menyusun 20 foto pemenang *Golden Ticket* ke dalam template grid $4 \times 5$, serta 20 foto pemenang *Juara Tambahan Voucher* ke dalam template grid $4 \times 5$ siap posting.
  3. **Generate E-Sertifikat & Stiker Cetak Piala:** Mengunduh file resolusi tinggi siap cetak untuk **Stiker Piala 1 Kaki** (potret/persegi), **Stiker Piala 2 Kaki** (*landscape*), dan **Stiker Piala 4 Kaki** (*landscape* ekstra lebar) sesuai jenis hadiah masing-masing pemenang maupun peserta *Promo Anti Zonk*.
  4. **Manajemen Pengiriman & Resi:** Mencatat alamat pengiriman, nomor rekening/e-wallet pemenang uang tunai, status transfer hadiah, serta nomor resi ekspedisi piala fisik.

---

### 3.3 Modul C: Panel Otoritas Tertinggi Owner (`Owner Control Center`)

#### FR-08: Manajemen Siklus Multi-Event
* *Owner* dapat membuat seri event baru (misal: *Event Ke-4*), menyalin konfigurasi dari event sebelumnya (*Duplicate Event*), mengatur tema, deskripsi, jadwal pembukaan, tanggal `RESMI CLOSE`, tanggal pengumuman, harga paket, serta mengaktifkan/menonaktifkan fitur **Promo Anti Zonk** dan **Giveaway Piala** (beserta label khusus giveaway yang sedang diadakan).
* Perubahan status event (`DRAFT` $\rightarrow$ `OPEN` $\rightarrow$ `CLOSED_JUDGING` $\rightarrow$ `ANNOUNCED` $\rightarrow$ `ARCHIVED`) dikendalikan sepenuhnya oleh *Owner*.

#### FR-09: Visual Template Builder (*Custom Design Studio*)
* *Owner* memiliki akses penuh untuk mengelola aset desain di setiap seri event tanpa perlu mengubah kode program:
  * **Jenis Slot Template yang Didukung:**
    1. `PARTICIPANT_FRAME` (Bingkai Postingan Peserta — rasio 1:1 atau 4:5)
    2. `WINNER_SINGLE_FRAME` (Bingkai Pemenang Individu — Utama & *Lucky Winners*)
    3. `GRID_20_GOLDEN_TICKET` (Latar/Header Kolase $4 \times 5$ untuk 20 Penerima Golden Ticket)
    4. `GRID_20_VOUCHER` (Latar/Header Kolase $4 \times 5$ untuk 20 Penerima Voucher 10rb)
    5. `E_CERTIFICATE` (Template Sertifikat Digital Pemenang)
    6. `TROPHY_STICKER_1_LEG` (Template Stiker Cetak Piala 1 Kaki — Proporsi Tegak)
    7. `TROPHY_STICKER_2_LEGS` (Template Stiker Cetak Piala 2 Kaki — Proporsi *Landscape*)
    8. `TROPHY_STICKER_4_LEGS` (Template Stiker Cetak Piala 4 Kaki — Proporsi *Landscape* Lebar)
  * **Konfigurator Kanvas Interaktif:**
    * *Owner* mengunggah file desain bingkai/latar (`PNG` transparan atau `JPG` resolusi tinggi).
    * *Owner* mengatur kotak *bounding box* ($X, Y, \text{Width}, \text{Height}$, bentuk kotak/lengkung *arch*) untuk penempatan foto peserta, serta mengatur posisi teks dinamis (`{{nama_anak}}`, `{{nomor_peserta}}`, `{{kategori}}`, `{{predikat_juara}}`, `{{tema_event}}`) lengkap dengan pilihan jenis huruf (*font*), ukuran, warna, perataan (*alignment*), dan *text-stroke/outline*.
    * Menyediakan fitur **Live Preview** dengan data sampel sebelum template disimpan dan dipublikasikan ke ruang kerja Admin.

#### FR-10: Panel Penjurian Tertutup & Penetapan Pemenang Manual
* Karena parameter *Best Popular* (pantauan *like* & komentar IG) dan *Lucky Winners* (jenis giveaway yang dinamis) dipantau langsung oleh *Owner*, seluruh penetapan pemenang dilakukan secara manual oleh *Owner* melalui antarmuka kurasi visual:
  * **Filter & Tampilan Galeri:** *Owner* dapat memfilter seluruh peserta terverifikasi berdasarkan kategori (**Baby** atau **Kids**), paket foto, atau mencari berdasarkan Nomor Peserta / Akun IG, serta menandai foto favorit selama penjurian (*shortlist/star*).
  * **Penetapan Pemenang Utama (Dipisah Baby & Kids):**
    * `Best of the Best` (`Rp 200.000` + Piala 4 Kaki/Utama + Piagam)
    * `Juara Umum` (`Rp 100.000` + Piala 2 Kaki + E-Piagam)
    * `Juara Harapan` (`Rp 75.000` + E-Piagam)
    * `Juara Favorite` (`Rp 50.000` + E-Piagam)
    * `Best Popular` (Piala + E-Piagam)
  * **Penetapan Pemenang Giveaway:**
    * *Owner* memilih peserta pemenang *Lucky Winners* (misal: 3 pemenang Piala Marmer 1 Kaki) dan dapat menyesuaikan teks label predikat sesuai tema giveaway yang sedang berlangsung (contoh: `LUCKY WINNERS KIDS`, `LUCKY WINNERS BABY`, atau label giveaway kustom lainnya).
  * **Penetapan 20 Golden Ticket & 20 Juara Tambahan:**
    * *Owner* memilih hingga 20 peserta untuk menerima **Golden Ticket (Free 3 Photo)** dan hingga 20 peserta untuk menerima **Juara Tambahan (Voucher Rp 10.000)**.
    * Begitu *Owner* menekan tombol **Publish Winners**, sistem otomatis:
      1. Mengubah status event menjadi `ANNOUNCED`.
      2. Menerbitkan kode kupon digital (`FREE_3_PHOTO` dan `VOUCHER_10K`) yang langsung tertaut ke profil/akun IG pemenang untuk dipakai pada event berikutnya.
      3. Mencatat status *cooldown* 3x event pada pemenang *Best of the Best*.

#### FR-11: Histori Lintas Event & Rekapitulasi Keuangan
* *Owner* dapat menelusuri arsip lengkap setiap seri event terdahulu (Event 1, Event 2, Event 3, dst.), melihat total pendaftar per kategori, omzet pendaftaran reguler vs *Promo Anti Zonk*, total hadiah tunai, tingkat penukaran (*redemption rate*) kupon, serta riwayat partisipasi setiap anak.

---

## 4. Arsitektur Teknis & Desain Database

### 4.1 Rekomendasi Stack Teknologi
* **Frontend:** React / Next.js (TypeScript) + Tailwind CSS.
* **Rendering Engine Desain Otomatis:** HTML5 Canvas API / Konva.js (berjalan di sisi klien maupun server untuk merender gambar resolusi tinggi `300 DPI` untuk stiker piala dan `1080x1350px` untuk Instagram tanpa beban berat pada server).
* **Backend & Auth:** Node.js / Supabase atau Laravel dengan autentikasi berbasis peran (*Role-Based JWT/Session*).
* **Database:** PostgreSQL / MySQL (relasional untuk menjaga integritas transaksi, nomor peserta unik, dan validasi kupon).
* **Object Storage:** AWS S3 / Cloudflare R2 / Supabase Storage (menyimpan foto asli peserta, aset template *Owner*, serta hasil render akhir).

### 4.2 Skema Database Relasional (ERD)

```sql
-- 1. Tabel Pengguna (Owner & Admin)
CREATE TABLE users (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) CHECK (role IN ('OWNER', 'ADMIN')) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabel Seri Event (Multi-Event History)
CREATE TABLE events (
    id SERIAL PRIMARY KEY,
    event_number INT UNIQUE NOT NULL, -- Contoh: 3 untuk Event Ke-3
    title VARCHAR(150) NOT NULL,      -- Contoh: "Laksha Tuah Photo Contest Event Ke-3"
    theme VARCHAR(100) NOT NULL,      -- Contoh: "Bebas"
    description TEXT,
    open_date TIMESTAMP NOT NULL,
    close_date TIMESTAMP NOT NULL,
    announcement_date TIMESTAMP NOT NULL,
    status VARCHAR(30) CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED_JUDGING', 'ANNOUNCED', 'ARCHIVED')) DEFAULT 'DRAFT',
    is_anti_zonk_active BOOLEAN DEFAULT TRUE,
    is_giveaway_active BOOLEAN DEFAULT TRUE,
    giveaway_title VARCHAR(150),      -- Contoh: "Giveaway 3 Piala Marmer"
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Tabel Paket Harga per Event
CREATE TABLE event_packages (
    id SERIAL PRIMARY KEY,
    event_id INT REFERENCES events(id) ON DELETE CASCADE,
    package_code VARCHAR(30) NOT NULL, -- 'REG_1', 'REG_3', 'REG_6', 'ANTI_ZONK_1LEG', 'ANTI_ZONK_2LEGS'
    package_name VARCHAR(100) NOT NULL,
    photo_quota INT NOT NULL,
    price DECIMAL(12, 2) NOT NULL,
    includes_trophy BOOLEAN DEFAULT FALSE,
    trophy_type VARCHAR(20)            -- NULL, '1_LEG', '2_LEGS', '4_LEGS'
);

-- 4. Tabel Template Desain Kustom (Dikelola oleh Owner)
CREATE TABLE event_templates (
    id SERIAL PRIMARY KEY,
    event_id INT REFERENCES events(id) ON DELETE CASCADE,
    template_type VARCHAR(40) NOT NULL, -- 'PARTICIPANT_FRAME', 'WINNER_SINGLE_FRAME', 'GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER', 'E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS'
    canvas_width INT NOT NULL,          -- Contoh: 1080 atau dimensi cetak stiker
    canvas_height INT NOT NULL,
    overlay_image_url TEXT NOT NULL,    -- URL aset PNG/JPG dari Owner
    layout_config JSONB NOT NULL,       -- Koordinat X, Y, W, H foto, font, warna, dan bounding box teks dinamis
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Tabel Pendaftaran & Peserta (1 Pendaftar = 1 Nomor Peserta)
CREATE TABLE registrations (
    id UUID PRIMARY KEY,
    event_id INT REFERENCES events(id) ON DELETE CASCADE,
    participant_number INT,             -- Diisi otomatis saat APPROVED (1, 2, 3, ...)
    child_full_name VARCHAR(150) NOT NULL,
    birth_date DATE NOT NULL,
    age_display VARCHAR(50) NOT NULL,
    category VARCHAR(10) CHECK (category IN ('BABY', 'KIDS')) NOT NULL,
    domicile VARCHAR(100) NOT NULL,
    instagram_handle VARCHAR(100) NOT NULL,
    whatsapp_number VARCHAR(30) NOT NULL,
    package_id INT REFERENCES event_packages(id),
    coupon_id UUID NULL,                -- Diisi jika mengklaim Golden Ticket / Voucher
    original_amount DECIMAL(12, 2) NOT NULL,
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    final_amount DECIMAL(12, 2) NOT NULL,
    payment_proof_url TEXT,
    intake_source VARCHAR(20) CHECK (intake_source IN ('SELF_SERVICE', 'ADMIN_MANUAL')) DEFAULT 'SELF_SERVICE',
    status VARCHAR(25) CHECK (status IN ('PENDING_VERIFY', 'APPROVED', 'REJECTED')) DEFAULT 'PENDING_VERIFY',
    rejection_reason TEXT,
    is_posted_to_ig BOOLEAN DEFAULT FALSE,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, participant_number)
);

-- 6. Tabel File Foto Peserta (Multi-foto terikat pada 1 Registration)
CREATE TABLE registration_photos (
    id UUID PRIMARY KEY,
    registration_id UUID REFERENCES registrations(id) ON DELETE CASCADE,
    photo_index INT NOT NULL,           -- Urutan foto ke-1, ke-2, dst.
    raw_photo_url TEXT NOT NULL,        -- Foto asli peserta
    framed_photo_url TEXT,              -- Hasil render otomatis ke bingkai peserta
    is_shortlisted BOOLEAN DEFAULT FALSE -- Penanda favorit Owner saat penjurian
);

-- 7. Tabel Pemenang & Gelar Juara
CREATE TABLE winners (
    id UUID PRIMARY KEY,
    event_id INT REFERENCES events(id) ON DELETE CASCADE,
    registration_id UUID REFERENCES registrations(id) ON DELETE CASCADE,
    selected_photo_id UUID REFERENCES registration_photos(id),
    award_group VARCHAR(30) CHECK (award_group IN ('MAIN_CATEGORY', 'GIVEAWAY_LUCKY', 'GOLDEN_TICKET', 'VOUCHER_EXTRA')) NOT NULL,
    category_scope VARCHAR(15) CHECK (category_scope IN ('BABY', 'KIDS', 'ALL')) NOT NULL,
    award_title VARCHAR(100) NOT NULL,  -- Contoh: 'Best of the Best', 'Juara Umum', 'Lucky Winners Kids', 'Golden Ticket'
    cash_prize DECIMAL(12, 2) DEFAULT 0,
    trophy_type VARCHAR(20),            -- NULL, '1_LEG', '2_LEGS', '4_LEGS'
    winner_poster_url TEXT,             -- Hasil render frame pemenang individu
    e_certificate_url TEXT,             -- Hasil render e-sertifikat
    trophy_sticker_url TEXT,            -- Hasil render stiker cetak piala sesuai ukuran
    fulfillment_status VARCHAR(25) CHECK (fulfillment_status IN ('PENDING', 'TRANSFERRED', 'SHIPPED', 'COMPLETED')) DEFAULT 'PENDING',
    tracking_number VARCHAR(100),       -- Nomor resi ekspedisi piala
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. Tabel Kupon Retensi (Golden Ticket & Voucher 10rb Lintas Event)
CREATE TABLE coupons (
    id UUID PRIMARY KEY,
    coupon_code VARCHAR(30) UNIQUE NOT NULL, -- Contoh: 'LT3-GT-0842'
    coupon_type VARCHAR(20) CHECK (coupon_type IN ('FREE_3_PHOTO', 'VOUCHER_10K')) NOT NULL,
    discount_value DECIMAL(12, 2) NOT NULL,  -- 30000 untuk Free 3 Photo, 10000 untuk Voucher
    issued_from_event_id INT REFERENCES events(id),
    owner_instagram VARCHAR(100) NOT NULL,
    owner_child_name VARCHAR(150) NOT NULL,
    status VARCHAR(20) CHECK (status IN ('ACTIVE', 'LOCKED', 'REDEEMED', 'EXPIRED')) DEFAULT 'ACTIVE',
    redeemed_in_registration_id UUID REFERENCES registrations(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## 5. Spesifikasi Mesin Render Desain Otomatis (`Canvas Engine`)

Agar seluruh desain yang dibuat oleh *Owner* dapat diaplikasikan secara otomatis tanpa distorsi ukuran cetak:

1. **Sistem Koordinat Proporsional (*Normalized Coordinates*):**
   * Semua posisi foto dan teks disimpan dalam persentase relatif ($0\% - 100\%$) terhadap lebar dan tinggi kanvas template sehingga tetap tajam saat dirender pada resolusi pratinjau maupun resolusi cetak tinggi.
2. **Mode Pemotongan Foto Cerdas (*Smart Object-Fit Cover*):**
   * Saat foto peserta ditempel ke area bingkai (baik kotak maupun lengkung *arch*), mesin kanvas memusatkan posisi pemotongan ke bagian atas-tengah (*top-center bias*) untuk mencegah terpotongnya bagian kepala anak sesuai syarat lomba poin ke-4.
3. **Presisi Ukuran Stiker Cetak Piala:**
   * Setiap template stiker piala menyimpan metadata dimensi fisik cetak dalam milimeter ($\text{mm}$) atau rasio aspek baku:
     * **Piala 1 Kaki:** Proporsi potret/persegi untuk dudukan marmer standar.
     * **Piala 2 Kaki:** Proporsi *landscape* mencakup lebar dua pilar dudukan.
     * **Piala 4 Kaki:** Proporsi *landscape* ekstra lebar mencakup empat pilar dudukan.
   * File diekspor dalam format `PNG` / `PDF` beresolusi `300 DPI` agar siap langsung dikirim ke percetakan stiker tanpa perlu diubah ukurannya lagi oleh admin.
4. **Auto-Grid Generator ($4 \times 5 = 20\text{ Slot}$):**
   * Saat *Owner* memilih 20 pemenang *Golden Ticket* atau 20 pemenang *Juara Tambahan*, mesin kanvas otomatis mengisi 20 kotak koordinat pada template grid menggunakan foto utama masing-masing pemenang secara berurutan dan menghasilkan 1 file poster siap unggah.

---

## 6. Alur Pengujian & Kriteria Penerimaan (Acceptance Criteria)

| ID Uji | Skenario Pengujian | Hasil yang Diharapkan |
| :--- | :--- | :--- |
| **AC-01** | Peserta mendaftar lewat portal publik dengan usia anak 2 tahun 4 bulan | Sistem otomatis mengklasifikasikan peserta ke kategori **BABY**. |
| **AC-02** | Pemenang *Best of the Best* di Event Ke-3 mencoba mendaftar pada Event Ke-4 atau Event Ke-5 | Sistem mendeteksi histori juara dan menampilkan pesan bahwa akun baru dapat mendaftar kembali minimal pada **Event Ke-6** (jeda 3x event). |
| **AC-03** | Peserta memasukkan kode *Golden Ticket* dari Event Ke-3 saat memilih paket 3 foto di Event Ke-4 | Total tagihan otomatis menjadi `Rp 0`, bukti transfer tidak diwajibkan, dan kupon terkunci untuk pendaftaran tersebut. |
| **AC-04** | Peserta mengambil paket 6 foto dan disetujui (*Approved*) oleh Admin | Sistem menerbitkan **1 Nomor Peserta unik** yang sama untuk keenam foto tersebut, dan seluruh foto ter-render otomatis ke bingkai peserta. |
| **AC-05** | *Owner* mengubah posisi kotak foto dan warna teks nama anak pada template *Stiker Piala 4 Kaki* | Perubahan tersimpan di konfigurasi template dan langsung diterapkan saat Admin mengunduh stiker piala pemenang *Best of the Best*. |
| **AC-06** | *Owner* menetapkan pemenang *Best Popular* dan 3 *Lucky Winners* secara manual pada panel penjurian | Status pemenang tersimpan, poster bingkai individu dan E-Sertifikat langsung tersedia untuk diunduh oleh Admin maupun pemenang di portal publik. |