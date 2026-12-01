// app.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, increment } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth, onAuthStateChanged, getRedirectResult } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

function bacaStorageAman(key, fallback = null) {
    try {
        return localStorage.getItem(key);
    } catch (_) {
        return fallback;
    }
}

function tulisStorageAman(key, value) {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch (_) {
        return false;
    }
}

function hapusStorageAman(key) {
    try {
        localStorage.removeItem(key);
    } catch (_) {
        // abaikan jika storage diblokir
    }
}

function parseJsonAman(raw, fallback) {
    if (!raw) return fallback;
    try {
        return JSON.parse(raw);
    } catch (_) {
        return fallback;
    }
}

function tampilkanErrorAppAman(judul, pesan) {
    try {
        if (!document.body) return;
        let box = document.getElementById("lokerDebugErrorBanner");
        if (!box) {
            box = document.createElement("div");
            box.id = "lokerDebugErrorBanner";
            box.style.cssText = [
                "position:fixed",
                "top:8px",
                "left:8px",
                "right:8px",
                "z-index:99999",
                "background:#fef2f2",
                "color:#991b1b",
                "border:2px solid #ef4444",
                "border-radius:10px",
                "padding:10px 12px",
                "font-family:sans-serif",
                "font-size:12px",
                "font-weight:700",
                "box-shadow:0 6px 20px rgba(0,0,0,0.25)",
                "word-break:break-word"
            ].join(";");
            document.body.appendChild(box);
        }
        box.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                <span>⚠️ ${String(judul || "Error")}</span>
                <button type="button" onclick="this.parentElement.parentElement.remove()" style="background:#ef4444;color:#fff;border:none;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:800;cursor:pointer;">Tutup</button>
            </div>
            <div style="font-weight:600;color:#7f1d1d;">${String(pesan || "")}</div>
        `;
    } catch (_) {
        // abaikan jika DOM belum siap
    }
}

window.addEventListener("error", (event) => {
    const msg = event?.message || "Terjadi error skrip";
    const src = event?.filename ? ` (${event.filename.split("/").pop()}:${event.lineno || 0})` : "";
    tampilkanErrorAppAman("Error JavaScript", msg + src);
});

window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason?.message || String(event?.reason || "Promise gagal");
    tampilkanErrorAppAman("Error Async / Module", reason);
});

hapusStorageAman('loker_admin_session');

const WELCOME_POPUP_STORAGE_KEY = "lokerbaraya_welcome_dismissed_date";
const WELCOME_WA_GROUP_LINK = "https://chat.whatsapp.com/EzaO1H3hmAxJUYPirKmTKr?s=cl&p=a&iam=2";

const defaultDataProfilPT = [
    {
        nama: "PT Pilar Surya Cemerlang",
        logo: "PS",
        logoImg: "",
        industri: "Telekomunikasi",
        jumlahPegawai: "501 - 1000 pegawai",
        profilPt: "PERUSAHAAN YANG BERGERAK DI PENYEDIAAN JASA LAYANAN INTERNET RUMAHAN (WIFI).",
        email: "recruitment@pilarsuryacemerlang.co.id",
        alamat: "Jl. Pungkur No.217C RT.01 RW.07, Regol, Kota Bandung, Jawa Barat",
        website: "https://pilarsuryacemerlang.co.id",
        wa: "6282310488401",
        verified: true
    },
    {
        nama: "PT Panca Buana Abadi",
        logo: "PB",
        logoImg: "",
        industri: "Manufaktur Tekstil",
        jumlahPegawai: "501 - 1000 pegawai",
        profilPt: "PT Panca Buana Abadi adalah perusahaan manufaktur terpadu di Batujajar yang memproduksi kain berkualitas tinggi.",
        email: "recruitment@pancabuana.co.id",
        alamat: "Jl. Raya Batujajar No. 120, Batujajar, Kab. Bandung Barat",
        website: "https://pancabuanaabadi.co.id",
        wa: "6282310488401",
        verified: true
    }
];

const cachedPT = parseJsonAman(bacaStorageAman('loker_cache_pt', null), null);
const cachedLoker = parseJsonAman(bacaStorageAman('loker_cache_data', null), null);

window.dataProfilPT = Array.isArray(cachedPT) && cachedPT.length > 0 ? cachedPT : [...defaultDataProfilPT];
window.dataLoker = Array.isArray(cachedLoker) ? cachedLoker : [];
window.daftarGrupWA = [
    { id: "default-wa-1", nama: "Grup WhatsApp Loker #1", link: WELCOME_WA_GROUP_LINK }
];
window.isAdminLoggedIn = false;

let db = null;
let auth = null;
let pendingSharedJobId = new URLSearchParams(window.location.search).get('id');

function pastikanDbSiap() {
    if (!db && window.firebaseConfig) {
        try {
            const app = window.firebaseApp || initializeApp(window.firebaseConfig);
            window.firebaseApp = app;
            db = window.db || getFirestore(app);
            window.db = db;
        } catch (err) {
            console.error("pastikanDbSiap error:", err);
        }
    }
    return db;
}

if (window.firebaseConfig) {
    try {
        const app = initializeApp(window.firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);
        window.firebaseApp = app;
        window.db = db;
        window.auth = auth;

        getRedirectResult(auth)
            .then((result) => {
                if (result && result.user) {
                    window.isAdminLoggedIn = true;
                    tampilkanNotifToast(`Login Google berhasil (${result.user.email})!`);
                    gantiTabNavigasi("admin");
                }
            })
            .catch((err) => {
                console.error("Redirect Auth Error:", err);
            });

        onAuthStateChanged(auth, (user) => {
            window.isAdminLoggedIn = !!user;
            updateUIAdminStatus();
            if (typeof window.renderAdminDaftarLoker === 'function') window.renderAdminDaftarLoker();
            if (typeof window.renderAdminDaftarPT === 'function') window.renderAdminDaftarPT();
        });

        onSnapshot(
            collection(db, "profilPT"),
            (snapshot) => {
                const listPT = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
                if (listPT.length > 0) {
                    window.dataProfilPT = listPT;
                    tulisStorageAman('loker_cache_pt', JSON.stringify(listPT));
                } else {
                    window.dataProfilPT = [...defaultDataProfilPT];
                }
                renderDirektoriPT();
                if (typeof window.muatDropdownPtAdmin === 'function') window.muatDropdownPtAdmin();
                if (typeof window.renderAdminDaftarPT === 'function') window.renderAdminDaftarPT();
            },
            (err) => {
                console.error("Firestore profilPT error:", err);
            }
        );

        onSnapshot(
            collection(db, "loker"),
            (snapshot) => {
                const rawList = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
                window.dataLoker = rawList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                tulisStorageAman('loker_cache_data', JSON.stringify(window.dataLoker));

                renderStatistikBeranda();
                tampilkanRekomendasi();
                jalankanFilter();
                if (typeof window.renderAdminDaftarLoker === 'function') window.renderAdminDaftarLoker();

                if (pendingSharedJobId) {
                    const target = window.dataLoker.find(item => String(item.id) === String(pendingSharedJobId));
                    if (target) {
                        pendingSharedJobId = null;
                        bukaDetail(target.id);
                    }
                }
            },
            (err) => {
                console.error("Firestore loker error:", err);
                tampilkanNotifToast("Gagal memuat data dari server: " + err.message);
                renderStatistikBeranda();
                tampilkanRekomendasi();
                jalankanFilter();
            }
        );

        onSnapshot(
            collection(db, "waGroups"),
            (snapshot) => {
                const listWA = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
                if (listWA.length > 0) {
                    window.daftarGrupWA = listWA;
                }
                renderDaftarGrupWA();
            },
            (err) => {
                console.error("Firestore waGroups error:", err);
            }
        );
    } catch (err) {
        console.error("Firebase Init Error:", err);
        tampilkanErrorAppAman("Firebase Init Error", err?.message || String(err));
    }
}

let selectedStatus = "Semua";
let selectedPref = "Semua";
let selectedJenisKerja = "Semua";
let selectedLokasi = "Semua";
let selectedPendidikan = "Semua";
let keywordPencarian = "";
let halamanAktif = 1;
const itemPerHalaman = 5;

let savedJobs = parseJsonAman(bacaStorageAman('loker_saved', '[]'), []);
if (!Array.isArray(savedJobs)) savedJobs = [];

let riwayatLamaran = parseJsonAman(bacaStorageAman('loker_riwayat', '[]'), []);
if (!Array.isArray(riwayatLamaran)) riwayatLamaran = [];

const svgMoon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const svgSun = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';

const daftarSloganMotivasi = [
    "\"Semangat hari ini! Peluang terbaik datang bagi mereka yang tak kenal menyerah.\"",
    "\"Jangan batasi tantanganmu, tantang batas kemampuanmu. Sukses adalah milik yang konsisten!\"",
    "\"Langkah kecil setiap hari membimbingmu menuju karir impian di Bandung Raya.\"",
    "\"Gagal itu biasa, bangkit dan terus mencoba adalah kunci kemenangan seorang pejuang kerja.\"",
    "\"Fokus pada proses, yakinkan diri, masa depan cerah menanti usahamu hari ini!\""
];

document.addEventListener("DOMContentLoaded", () => {
    inisialisasiTemaOtomatis();
    muatDataProfilKeForm();
    aturSloganMotivasiRandom();
    updateUIAdminStatus();
    renderDirektoriPT();
    renderStatistikBeranda();
    tampilkanRekomendasi();
    jalankanFilter();

    const searchInput = document.getElementById("searchInput");
    if (searchInput) {
        searchInput.addEventListener("input", (e) => {
            keywordPencarian = e.target.value.toLowerCase();
        });
        searchInput.addEventListener("keypress", (e) => {
            if (e.key === 'Enter') jalankanPencarianUtama();
        });
    }

    setTimeout(() => {
        tampilkanWelcomePopupOtomatis();
    }, 350);
});

function tampilkanWelcomePopupOtomatis() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("id")) return;

    const hariIni = new Date().toISOString().slice(0, 10);
    const sudahDitutupHariIni = bacaStorageAman(WELCOME_POPUP_STORAGE_KEY) === hariIni;
    if (sudahDitutupHariIni) return;

    const linkGrup = WELCOME_WA_GROUP_LINK;
    if (typeof bukaCustomPopup !== "function") return;

    bukaCustomPopup({
        judul: "Selamat Datang di Loker Baraya",
        isiHTML: `
            <div class="welcome-popup-box">
                <p class="welcome-popup-lead">
                    Pejuang kerja Bandung Raya, Cimahi &amp; KBB, yuk gabung grup <strong>Loker Baraya 🔥</strong> buat update loker harian &amp; tukar info bareng!
                </p>
                <div class="welcome-warning-box">
                    <div class="welcome-warning-title">‼️ Hati-Hati Penipuan ‼️</div>
                    <div class="welcome-warning-text">
                        Melamar kerja 100% gratis. Waspada jika ada yang minta biaya/transfer.
                    </div>
                </div>
                <a href="${linkGrup}" target="_blank" rel="noopener noreferrer" class="welcome-wa-btn">
                    Info Loker Cimahi &amp; KBB 🔥
                </a>
                <label class="welcome-dont-show-label">
                    <input type="checkbox" id="welcomeJanganTampilkanHariIni" checked>
                    <span>Jangan tampilkan lagi hari ini</span>
                </label>
            </div>
        `,
        tombolBatal: "",
        tombolOk: "Mulai Cari Loker",
        kelasTombolOk: "btn-popup-confirm",
        onConfirm: () => {
            const centang = document.getElementById("welcomeJanganTampilkanHariIni");
            if (centang && centang.checked) {
                tulisStorageAman(WELCOME_POPUP_STORAGE_KEY, hariIni);
            }
            return true;
        }
    });
}

function ekstrakTanggalIsoDeadline(rawDeadline) {
    const str = String(rawDeadline || "").trim();
    if (!str) return "";
    const lower = str.toLowerCase();
    if (["secepatnya", "tanpa deadline", "tidak ada deadline", "unlimited", "s/d kuota penuh", "-"].includes(lower)) {
        return "";
    }
    const matchIso = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (matchIso) return matchIso[1];
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().split("T")[0];
    }
    return str;
}

function hitungSisaHariDeadline(rawDeadline) {
    const iso = ekstrakTanggalIsoDeadline(rawDeadline);
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;

    const todayIso = new Date().toISOString().split("T")[0];
    const [y1, m1, d1] = todayIso.split("-").map(Number);
    const [y2, m2, d2] = iso.split("-").map(Number);

    const utcToday = Date.UTC(y1, m1 - 1, d1);
    const utcTarget = Date.UTC(y2, m2 - 1, d2);
    return Math.round((utcTarget - utcToday) / 86400000);
}

function cekApakahClosed(loker) {
    if (!loker || loker.buka === false) return true;
    const sisaHari = hitungSisaHariDeadline(loker.deadline);
    if (sisaHari === null) return false;
    return sisaHari < 0;
}

function ambilMetaDeadline(loker) {
    const isClosedManual = loker?.buka === false;
    const iso = ekstrakTanggalIsoDeadline(loker?.deadline);
    const sisaHari = hitungSisaHariDeadline(loker?.deadline);

    if (isClosedManual) {
        return {
            isClosed: true,
            hasDeadline: Boolean(iso),
            badgeText: "Tutup",
            detailText: iso ? `${iso} (Ditutup)` : "Tanpa Deadline (Ditutup)",
            bg: "#fee2e2",
            color: "#b91c1c",
            border: "#fecaca"
        };
    }

    if (!iso || sisaHari === null) {
        return {
            isClosed: false,
            hasDeadline: false,
            badgeText: "Tanpa Deadline",
            detailText: "Tanpa Deadline (Buka Terus)",
            bg: "#f0fdf4",
            color: "#15803d",
            border: "#bbf7d0"
        };
    }

    if (sisaHari < 0) {
        return {
            isClosed: true,
            hasDeadline: true,
            badgeText: "Berakhir",
            detailText: `${iso} (Berakhir)`,
            bg: "#fee2e2",
            color: "#b91c1c",
            border: "#fecaca"
        };
    }

    if (sisaHari === 0) {
        return {
            isClosed: false,
            hasDeadline: true,
            badgeText: "Deadline Hari Ini",
            detailText: `${iso} (Hari Ini)`,
            bg: "#ffedd5",
            color: "#c2410c",
            border: "#fed7aa"
        };
    }

    if (sisaHari <= 3) {
        return {
            isClosed: false,
            hasDeadline: true,
            badgeText: `H-${sisaHari} Deadline`,
            detailText: `${iso} (${sisaHari} hari lagi)`,
            bg: "#fef3c7",
            color: "#b45309",
            border: "#fde68a"
        };
    }

    return {
        isClosed: false,
        hasDeadline: true,
        badgeText: `Deadline ${iso}`,
        detailText: `${iso} (${sisaHari} hari lagi)`,
        bg: "#eff6ff",
        color: "#1d4ed8",
        border: "#bfdbfe"
    };
}

function renderBadgeDeadlineHTML(loker) {
    const meta = ambilMetaDeadline(loker);
    return `<span style="display:inline-flex;align-items:center;font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};line-height:1.2;">${meta.badgeText}</span>`;
}

function buatTemplateLamaranResmi(perusahaan, posisi) {
    const savedNama = bacaStorageAman("loker_nama") || "Pelamar";
    const savedWa = bacaStorageAman("loker_wa") || "-";
    const savedPendidikan = bacaStorageAman("loker_pendidikan") || "-";
    const savedDomisili = bacaStorageAman("loker_domisili") || "-";
    const savedKeahlian = bacaStorageAman("loker_keahlian") || "-";

    return `Yth. Bapak/Ibu HRD ${perusahaan}\ndi Tempat\n\nDengan hormat,\n\nSehubungan dengan informasi lowongan pekerjaan yang saya peroleh melalui portal Loker Baraya, saya yang bertanda tangan di bawah ini:\n\n• Nama : ${savedNama}\n• Pendidikan : ${savedPendidikan || '-'}\n• Domisili : ${savedDomisili || '-'}\n• Keahlian/Pengalaman : ${savedKeahlian || '-'}\n• No. WhatsApp : ${savedWa || '-'}\n\nBermaksud mengajukan lamaran kerja untuk menempati posisi ${posisi} di ${perusahaan}. Saya siap bekerja secara disiplin, bertanggung jawab, dan mengikuti seluruh tahapan seleksi.\n\nSebagai bahan pertimbangan, bersama email ini telah saya lampirkan CV dan dokumen pendukung lainnya dalam format PDF.\n\nBesar harapan saya untuk dapat diberikan kesempatan wawancara. Atas perhatian dan waktu Bapak/Ibu, saya ucapkan terima kasih.\n\nHormat saya,\n${savedNama}`;
}

function normalisasiDaftarPoin(input) {
    if (!input) return [];
    if (Array.isArray(input)) {
        return input
            .map(item => String(item || "").replace(/^[\s•\-\*]+/, "").trim())
            .filter(Boolean);
    }
    return String(input)
        .split(/\r?\n|•|;/)
        .map(item => item.replace(/^[\s•\-\*]+/, "").trim())
        .filter(Boolean);
}

function renderCeklisHijau(input, teksKosong = "Mengikuti ketentuan perusahaan.") {
    const daftar = normalisasiDaftarPoin(input);
    if (daftar.length === 0) {
        return `<div class="loker-check-empty">${teksKosong}</div>`;
    }

    const itemsHTML = daftar.map(poin => `
        <div class="loker-check-item">
            <span class="loker-check-icon" aria-hidden="true">✓</span>
            <span class="loker-check-text">${poin}</span>
        </div>
    `).join("");

    return `<div class="loker-check-list">${itemsHTML}</div>`;
}

function renderStatistikBeranda() {
    const container = document.getElementById("homeStatsContainer");
    if (!container) return;

    const totalLoker = window.dataLoker.length;
    const lokerAktif = window.dataLoker.filter(item => !cekApakahClosed(item)).length;
    const totalPelamar = window.dataLoker.reduce((acc, item) => acc + (Number(item.totalKlikLamar) || 0), 0);

    container.innerHTML = `
        <div class="home-stat-card">
            <div class="home-stat-num" style="color: var(--color-primary);">${totalLoker}</div>
            <div class="home-stat-lbl">Total Loker</div>
        </div>
        <div class="home-stat-card">
            <div class="home-stat-num" style="color: #16a34a;">${lokerAktif}</div>
            <div class="home-stat-lbl">Loker Aktif</div>
        </div>
        <div class="home-stat-card">
            <div class="home-stat-num" style="color: #7c3aed;">${totalPelamar}</div>
            <div class="home-stat-lbl">Pelamar</div>
        </div>
    `;
}

function bukaCustomPopup({ judul, tipe = "normal", isiHTML = "", tombolBatal = "Batal", tombolOk = "Oke", kelasTombolOk = "btn-popup-confirm", onConfirm = null }) {
    let overlay = document.getElementById("customUniversalPopup");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "customUniversalPopup";
        document.body.appendChild(overlay);
    }

    const headerClass = tipe === "danger" ? "custom-popup-title danger" : "custom-popup-title";
    const footerClass = tombolBatal ? "custom-popup-footer" : "custom-popup-footer single-btn";

    overlay.className = "custom-popup-overlay";
    overlay.innerHTML = `
        <div class="custom-popup-card" onclick="event.stopPropagation()">
            <div class="custom-popup-header">
                <div class="${headerClass}">${judul}</div>
                <button type="button" class="custom-popup-close" onclick="tutupCustomPopup()">&times;</button>
            </div>
            <div class="custom-popup-body">${isiHTML}</div>
            <div class="${footerClass}">
                ${tombolBatal ? `<button type="button" class="btn-popup-cancel" id="popupBtnCancel">${tombolBatal}</button>` : ""}
                <button type="button" class="${kelasTombolOk}" id="popupBtnOk">${tombolOk}</button>
            </div>
        </div>
    `;

    overlay.onclick = () => tutupCustomPopup();

    if (tombolBatal) {
        document.getElementById("popupBtnCancel").onclick = () => tutupCustomPopup();
    }

    document.getElementById("popupBtnOk").onclick = async () => {
        if (typeof onConfirm === "function") {
            const hasil = await onConfirm();
            if (hasil === false) return;
        }
        tutupCustomPopup();
    };
}

function tutupCustomPopup() {
    const overlay = document.getElementById("customUniversalPopup");
    if (overlay) overlay.remove();
}

function pilihChipAlasanLapor(el, teks) {
    document.querySelectorAll(".popup-reason-chip").forEach(c => c.classList.remove("selected"));
    el.classList.add("selected");
    const textarea = document.getElementById("inputAlasanLapor");
    if (textarea) textarea.value = teks;
}

function renderDaftarGrupWA() {
    const container = document.getElementById("drawerWaGroupsContainer");
    const adminControl = document.getElementById("drawerAdminWaControl");
    if (!container) return;

    if (adminControl) {
        if (window.isAdminLoggedIn) {
            adminControl.classList.remove("hidden");
        } else {
            adminControl.classList.add("hidden");
        }
    }

    container.innerHTML = window.daftarGrupWA.map((grup) => {
        const tombolHapus = (window.isAdminLoggedIn && window.daftarGrupWA.length > 0 && !String(grup.id).startsWith("default-"))
            ? `<button type="button" class="btn-hapus-grup-wa" title="Hapus Grup" onclick="hapusGrupWADinamis('${grup.id}')">&times;</button>`
            : '';

        return `
            <div class="drawer-wa-row">
                <a href="${grup.link}" target="_blank" class="drawer-item" style="text-decoration: none;" onclick="tutupHamburgerMenu()">
                    <span style="color: #22c55e; font-weight: 900; width: 24px; flex-shrink: 0;">WA</span>
                    <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${grup.nama}</span>
                </a>
                ${tombolHapus}
            </div>
        `;
    }).join('');
}

function bukaPopupTambahGrupWA() {
    if (!window.isAdminLoggedIn) return;
    tutupHamburgerMenu();

    const nomorBerikutnya = window.daftarGrupWA.length + 1;
    bukaCustomPopup({
        judul: "Tambah Grup WhatsApp Baru",
        isiHTML: `
            <div style="margin-bottom: 10px;">
                <label style="font-size: 11px; font-weight: 800; text-transform: uppercase;">Nama Grup WhatsApp:</label>
                <input type="text" id="inputNamaGrupWA" class="custom-popup-input" value="Grup WhatsApp Loker #${nomorBerikutnya}" placeholder="Contoh: Grup WhatsApp Loker #2">
            </div>
            <div>
                <label style="font-size: 11px; font-weight: 800; text-transform: uppercase;">Link Undangan Grup WA:</label>
                <input type="url" id="inputLinkGrupWA" class="custom-popup-input" placeholder="https://chat.whatsapp.com/...">
            </div>
        `,
        tombolBatal: "Batal",
        tombolOk: "Simpan Grup",
        kelasTombolOk: "btn-popup-success",
        onConfirm: async () => {
            const nama = document.getElementById("inputNamaGrupWA")?.value.trim();
            const link = document.getElementById("inputLinkGrupWA")?.value.trim();

            if (!nama || !link) {
                tampilkanNotifToast("Nama grup dan link WhatsApp wajib diisi!");
                return false;
            }

            try {
                const activeDb = pastikanDbSiap();
                await addDoc(collection(activeDb, "waGroups"), { nama, link });
                tampilkanNotifToast(`"${nama}" berhasil ditambahkan!`);
                return true;
            } catch (err) {
                tampilkanNotifToast("Gagal menambah grup: " + err.message);
                return false;
            }
        }
    });
}

async function hapusGrupWADinamis(id) {
    if (!window.isAdminLoggedIn) return;
    const target = window.daftarGrupWA.find(g => String(g.id) === String(id));
    if (!target) return;

    tutupHamburgerMenu();
    bukaCustomPopup({
        judul: "Hapus Grup WhatsApp",
        tipe: "danger",
        isiHTML: `Hapus <strong>${target.nama}</strong> dari daftar menu?`,
        tombolBatal: "Batal",
        tombolOk: "Ya, Hapus",
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            if (target && target.id) {
                const activeDb = pastikanDbSiap();
                await deleteDoc(doc(activeDb, "waGroups", String(target.id)));
                tampilkanNotifToast("Grup WhatsApp berhasil dihapus.");
                return true;
            }
            return false;
        }
    });
}

function aturSloganMotivasiRandom() {
    const el = document.getElementById("sloganMotivasi");
    if (!el) return;
    el.innerText = daftarSloganMotivasi[Math.floor(Math.random() * daftarSloganMotivasi.length)];
}

function updateUIAdminStatus() {
    renderDaftarGrupWA();
}

function updateBottomNavActive(tab) {
    ["navHome", "navSaved", "navPt", "navProfil"].forEach(id => {
        document.getElementById(id)?.classList.remove("active");
    });
    if (tab === 'home') document.getElementById("navHome")?.classList.add("active");
    if (tab === 'saved') document.getElementById("navSaved")?.classList.add("active");
    if (tab === 'profilPt') document.getElementById("navPt")?.classList.add("active");
    if (tab === 'profil') document.getElementById("navProfil")?.classList.add("active");
}

function gantiTabNavigasi(tab) {
    ["pageHome", "pageSaved", "pageProfil", "pageProfilPt", "pageAdmin"].forEach(id => {
        document.getElementById(id)?.classList.add("hidden");
    });

    updateBottomNavActive(tab);

    if (tab === 'home') {
        document.getElementById("pageHome")?.classList.remove("hidden");
        renderStatistikBeranda();
        jalankanFilter();
    } else if (tab === 'saved') {
        document.getElementById("pageSaved")?.classList.remove("hidden");
        renderSavedJobs();
    } else if (tab === 'profil') {
        document.getElementById("pageProfil")?.classList.remove("hidden");
        muatDataProfilKeForm();
        renderRiwayatLamaran();
    } else if (tab === 'profilPt') {
        document.getElementById("pageProfilPt")?.classList.remove("hidden");
        renderDirektoriPT();
    } else if (tab === 'admin') {
        if (window.isAdminLoggedIn) {
            document.getElementById("pageAdmin")?.classList.remove("hidden");
            if (typeof window.muatDropdownPtAdmin === 'function') window.muatDropdownPtAdmin();
            if (typeof window.renderAdminDaftarLoker === 'function') window.renderAdminDaftarLoker();
            if (typeof window.renderAdminDaftarPT === 'function') window.renderAdminDaftarPT();
        } else {
            document.getElementById("pageHome")?.classList.remove("hidden");
            updateBottomNavActive('home');
            if (typeof window.bukaLoginAdmin === 'function') {
                window.bukaLoginAdmin();
            } else {
                tampilkanNotifToast("Akses ditolak! Silakan login admin terlebih dahulu.");
            }
        }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleHamburgerMenu(event) {
    if (event) event.stopPropagation();
    renderDaftarGrupWA();
    document.getElementById("drawerOverlay")?.classList.toggle("hidden");
}

function tutupHamburgerMenu() {
    document.getElementById("drawerOverlay")?.classList.add("hidden");
}

function bukaFilterModal() {
    document.getElementById("filterModalOverlay")?.classList.remove("hidden");
}

function tutupFilterModal() {
    document.getElementById("filterModalOverlay")?.classList.add("hidden");
}

function pilihFilterChip(kategori, nilai, el) {
    const parent = el.parentElement;
    parent.querySelectorAll(".filter-chip").forEach(btn => btn.classList.remove("active"));
    el.classList.add("active");

    if (kategori === 'status') selectedStatus = nilai;
    if (kategori === 'pref') selectedPref = nilai;
    if (kategori === 'jenis') selectedJenisKerja = nilai;
    if (kategori === 'lokasi') selectedLokasi = nilai;
    if (kategori === 'pendidikan') selectedPendidikan = nilai;
}

function terapkanFilterModal() {
    halamanAktif = 1;
    tutupFilterModal();
    jalankanFilter();
    updateLabelFilterStatus();
}

function jalankanPencarianUtama() {
    const input = document.getElementById("searchInput");
    if (input) keywordPencarian = input.value.toLowerCase();
    halamanAktif = 1;
    jalankanFilter();
}

function resetSemuaFilter() {
    selectedStatus = "Semua";
    selectedPref = "Semua";
    selectedJenisKerja = "Semua";
    selectedLokasi = "Semua";
    selectedPendidikan = "Semua";
    keywordPencarian = "";

    const input = document.getElementById("searchInput");
    if (input) input.value = "";

    document.querySelectorAll(".filter-chips-wrap").forEach(wrap => {
        wrap.querySelectorAll(".filter-chip").forEach((btn, idx) => {
            if (idx === 0) btn.classList.add("active");
            else btn.classList.remove("active");
        });
    });

    const statusText = document.getElementById("filterStatusText");
    if (statusText) statusText.innerText = "Semua Filter";

    halamanAktif = 1;
    jalankanFilter();
}

function updateLabelFilterStatus() {
    let aktifCount = 0;
    if (selectedStatus !== "Semua") aktifCount++;
    if (selectedPref !== "Semua") aktifCount++;
    if (selectedJenisKerja !== "Semua") aktifCount++;
    if (selectedLokasi !== "Semua") aktifCount++;
    if (selectedPendidikan !== "Semua") aktifCount++;

    const statusText = document.getElementById("filterStatusText");
    if (statusText) statusText.innerText = aktifCount > 0 ? `Filter (${aktifCount})` : "Semua Filter";
}

async function catatStatistikKlikLamar(id, jenis) {
    const activeDb = pastikanDbSiap();
    if (!id || !activeDb) return false;

    const strId = String(id);
    const targetItem = window.dataLoker.find(item => String(item.id) === strId);
    if (targetItem) {
        targetItem.totalKlikLamar = (Number(targetItem.totalKlikLamar) || 0) + 1;
        if (jenis === 'wa') targetItem.klikWa = (Number(targetItem.klikWa) || 0) + 1;
        else if (jenis === 'email') targetItem.klikEmail = (Number(targetItem.klikEmail) || 0) + 1;
        else if (jenis === 'web') targetItem.klikWeb = (Number(targetItem.klikWeb) || 0) + 1;
        else if (jenis === 'form') targetItem.klikForm = (Number(targetItem.klikForm) || 0) + 1;
        renderStatistikBeranda();
        tampilkanRekomendasi();
        jalankanFilter();
        if (typeof window.renderAdminDaftarLoker === 'function') window.renderAdminDaftarLoker();
    }

    try {
        const updatePayload = { totalKlikLamar: increment(1) };
        if (jenis === 'wa') updatePayload.klikWa = increment(1);
        else if (jenis === 'email') updatePayload.klikEmail = increment(1);
        else if (jenis === 'web') updatePayload.klikWeb = increment(1);
        else if (jenis === 'form') updatePayload.klikForm = increment(1);

        await updateDoc(doc(activeDb, "loker", strId), updatePayload);
        return true;
    } catch (e) {
        console.error("Gagal menambah counter klik lamaran di Firestore:", e);
        if (e.code === "permission-denied") {
            tampilkanNotifToast("Counter belum terekam: periksa izin update Firestore rules untuk publik.");
        }
        return false;
    }
}

async function catatRiwayatLamaran(id, jenis = 'wa') {
    const strId = String(id);
    if (!riwayatLamaran.includes(strId)) {
        riwayatLamaran.unshift(strId);
        tulisStorageAman('loker_riwayat', JSON.stringify(riwayatLamaran));
    }
    return await catatStatistikKlikLamar(strId, jenis);
}

function formatUrlAman(rawUrl = "") {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed) return "";
    return trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : "https://" + trimmed;
}

async function prosesLamarWhatsApp(id, nomorWA, pesanEncoded) {
    await catatRiwayatLamaran(id, 'wa');
    const urlWa = `https://wa.me/${nomorWA}?text=${encodeURIComponent(decodeURIComponent(pesanEncoded))}`;
    window.open(urlWa, '_blank');
}

async function prosesLamarWebsite(id, urlWeb) {
    const finalUrl = formatUrlAman(urlWeb);
    if (!finalUrl) return;
    await catatRiwayatLamaran(id, 'web');
    window.open(finalUrl, '_blank', 'noopener,noreferrer');
}

async function prosesLamarForm(id, urlForm) {
    const finalUrl = formatUrlAman(urlForm);
    if (!finalUrl) return;
    await catatRiwayatLamaran(id, 'form');
    window.open(finalUrl, '_blank', 'noopener,noreferrer');
}

function renderRiwayatLamaran() {
    const container = document.getElementById("riwayatLamaranContainer");
    if (!container) return;

    container.innerHTML = "";
    const listRiwayat = window.dataLoker.filter(item => riwayatLamaran.includes(String(item.id)));

    if (listRiwayat.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.5rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Belum ada riwayat lamaran yang dikirim.</div>`;
        return;
    }

    listRiwayat.forEach(item => {
        const profil = ambilProfilPT(item.perusahaan);
        const logoContent = profil.logoImg ? `<img src="${profil.logoImg}" alt="Logo">` : profil.logo;
        const isClosed = cekApakahClosed(item);
        const statusBadge = isClosed ? '<span class="badge-closed">Ditutup</span>' : '<span class="badge-applied">Terkirim</span>';
        const deadlineBadge = renderBadgeDeadlineHTML(item);

        const card = document.createElement("div");
        card.className = `loker-card ${isClosed ? 'closed' : ''}`;
        card.onclick = () => bukaDetail(item.id);

        card.innerHTML = `
            <div class="card-top-row">
                <div class="card-main-info">
                    <div class="card-top-info">
                        <span>${statusBadge} ${deadlineBadge} <span class="job-type-tag">${item.jenisKerja}</span></span>
                        <span>${item.waktu}</span>
                    </div>
                    <h2 class="loker-title">${item.posisi}</h2>
                </div>
                <div class="company-logo-box">${logoContent}</div>
            </div>
            <div class="card-company-row">
                <span class="company-name">${item.perusahaan}</span>
            </div>
            <div class="card-spec-grid">
                <div class="spec-item">Pendidikan: ${item.pendidikan}</div>
                <div class="spec-item">Lokasi: ${item.wilayah}</div>
            </div>
        `;
        container.appendChild(card);
    });
}

function toggleBookmark(id) {
    const strId = String(id);
    const index = savedJobs.indexOf(strId);
    if (index > -1) {
        savedJobs.splice(index, 1);
        tampilkanNotifToast("Lowongan dihapus dari Favorit.");
    } else {
        savedJobs.push(strId);
        tampilkanNotifToast("Lowongan disimpan ke Favorit!");
    }
    tulisStorageAman('loker_saved', JSON.stringify(savedJobs));
    updateBookmarkButtonUI(strId);
    if (!document.getElementById("pageSaved")?.classList.contains("hidden")) renderSavedJobs();
}

function updateBookmarkButtonUI(id) {
    const btn = document.getElementById("modalBookmarkBtn");
    if (!btn) return;
    if (savedJobs.includes(String(id))) {
        btn.innerHTML = 'Tersimpan di Favorit';
        btn.classList.add("saved");
    } else {
        btn.innerHTML = 'Simpan ke Favorit';
        btn.classList.remove("saved");
    }
}

function renderSavedJobs() {
    const container = document.getElementById("savedJobContainer");
    const emptyState = document.getElementById("emptySavedState");
    if (!container) return;

    container.innerHTML = "";
    const listSaved = window.dataLoker.filter(item => savedJobs.includes(String(item.id)));

    if (listSaved.length === 0) {
        emptyState?.classList.remove("hidden");
        return;
    }
    emptyState?.classList.add("hidden");

    listSaved.forEach(item => {
        const profil = ambilProfilPT(item.perusahaan);
        const logoContent = profil.logoImg ? `<img src="${profil.logoImg}" alt="Logo">` : profil.logo;
        const verifiedIcon = (item.verified || profil.verified) ? `<span class="verified-badge">✔</span>` : '';
        const isClosed = cekApakahClosed(item);
        const jumlahPelamar = Number(item.totalKlikLamar) || 0;

        let badgeHTML = '';
        if (isClosed) badgeHTML = '<span class="badge-closed">Ditutup</span>';
        else if (riwayatLamaran.includes(String(item.id))) badgeHTML = '<span class="badge-applied">Terkirim</span>';
        else if (item.isPin) badgeHTML = '<span class="badge-new" style="background:#f59e0b;">Pin</span>';
        else if (item.isNew) badgeHTML = '<span class="badge-new">Baru</span>';

        const deadlineBadge = renderBadgeDeadlineHTML(item);

        const card = document.createElement("div");
        card.className = `loker-card ${isClosed ? 'closed' : ''}`;
        card.onclick = () => bukaDetail(item.id);

        card.innerHTML = `
            <div class="card-top-row">
                <div class="card-main-info">
                    <div class="card-top-info">
                        <span>${badgeHTML} ${deadlineBadge} <span class="job-type-tag">${item.jenisKerja}</span></span>
                        <span>${item.waktu}</span>
                    </div>
                    <h2 class="loker-title">${item.posisi}</h2>
                </div>
                <div class="company-logo-box">${logoContent}</div>
            </div>
            <div class="card-company-row">
                <span class="company-name">${item.perusahaan} ${verifiedIcon}</span>
                <span style="font-size: 11px; font-weight: 800; color: #6d28d9; background: rgba(124, 58, 237, 0.1); padding: 2px 8px; border-radius: 6px; flex-shrink: 0;">
                    ${jumlahPelamar} Pelamar
                </span>
            </div>
            <div class="card-spec-grid">
                <div class="spec-item">Pendidikan: ${item.pendidikan}</div>
                <div class="spec-item">Lokasi: ${item.wilayah}</div>
            </div>
        `;
        container.appendChild(card);
    });
}

function simpanProfilPelamar() {
    const nama = document.getElementById("profilNama")?.value.trim() || "";
    const wa = document.getElementById("profilWa")?.value.trim() || "";
    const pendidikan = document.getElementById("profilPendidikan")?.value.trim() || "";
    const domisili = document.getElementById("profilDomisili")?.value.trim() || "";
    const keahlian = document.getElementById("profilKeahlian")?.value.trim() || "";

    if (keahlian.toLowerCase() === "admin123" || keahlian.toLowerCase() === "adminbaraya") {
        if (window.isAdminLoggedIn) {
            gantiTabNavigasi('admin');
        } else if (typeof window.bukaLoginAdmin === 'function') {
            window.bukaLoginAdmin();
        } else {
            tampilkanNotifToast("Modul login admin belum siap, muat ulang halaman.");
        }
        return;
    }

    tulisStorageAman("loker_nama", nama);
    tulisStorageAman("loker_wa", wa);
    tulisStorageAman("loker_pendidikan", pendidikan);
    tulisStorageAman("loker_domisili", domisili);
    tulisStorageAman("loker_keahlian", keahlian);

    const notif = document.getElementById("profilNotif");
    if (notif) {
        notif.classList.remove("hidden");
        setTimeout(() => notif.classList.add("hidden"), 3000);
    }
}

function muatDataProfilKeForm() {
    if (document.getElementById("profilNama")) {
        document.getElementById("profilNama").value = bacaStorageAman("loker_nama") || "";
        document.getElementById("profilWa").value = bacaStorageAman("loker_wa") || "";
        document.getElementById("profilPendidikan").value = bacaStorageAman("loker_pendidikan") || "";
        document.getElementById("profilDomisili").value = bacaStorageAman("loker_domisili") || "";
        document.getElementById("profilKeahlian").value = bacaStorageAman("loker_keahlian") || "";
    }
}

function inisialisasiTemaOtomatis() {
    const savedTheme = bacaStorageAman("loker_baraya_theme");
    const jamSekarang = new Date().getHours();
    const icon = document.getElementById("darkModeIcon");
    if (savedTheme === "dark" || (!savedTheme && (jamSekarang >= 18 || jamSekarang < 6))) {
        document.body.classList.add("dark-mode");
        if (icon) icon.innerHTML = svgSun;
    } else {
        document.body.classList.remove("dark-mode");
        if (icon) icon.innerHTML = svgMoon;
    }
}

function toggleDarkMode() {
    document.body.classList.toggle("dark-mode");
    const isDark = document.body.classList.contains("dark-mode");
    tulisStorageAman("loker_baraya_theme", isDark ? "dark" : "light");
    const icon = document.getElementById("darkModeIcon");
    if (icon) icon.innerHTML = isDark ? svgSun : svgMoon;
}

function ambilProfilPT(namaPerusahaan) {
    const pt = window.dataProfilPT.find(p => (p.nama || "").toLowerCase() === String(namaPerusahaan || "").toLowerCase());
    if (pt) return pt;
    return {
        nama: namaPerusahaan,
        logo: String(namaPerusahaan || "PT").substring(0, 2).toUpperCase(),
        logoImg: "",
        industri: "Umum",
        jumlahPegawai: "10 - 50 pegawai",
        profilPt: `${namaPerusahaan} adalah perusahaan mitra resmi.`,
        email: "hrd@perusahaan.com",
        alamat: "Bandung Raya",
        website: "",
        wa: "6282310488401",
        verified: false
    };
}

function tampilkanRekomendasi() {
    const container = document.getElementById("rekomendasiContainer");
    if (!container) return;

    if (!window.dataLoker || window.dataLoker.length === 0) {
        container.innerHTML = `<div style="font-size: 12px; color: var(--text-muted); padding: 10px 4px;">Belum ada rekomendasi lowongan tersedia.</div>`;
        return;
    }

    const sorted = [...window.dataLoker].sort((a, b) => (b.isPin ? 1 : 0) - (a.isPin ? 1 : 0));
    const dataRekomendasi = sorted.slice(0, 4);

    container.innerHTML = dataRekomendasi.map(item => `
        <div class="rekomendasi-card brutal-card" onclick="bukaDetail('${item.id}')">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-bottom: 8px; flex-wrap: wrap;">
                <span style="font-size: 10px; background: ${item.isPin ? '#f59e0b' : 'var(--color-primary)'}; color: white; padding: 2px 7px; border-radius: 6px; font-weight: 800;">${item.isPin ? 'Unggulan' : 'Terbaru'}</span>
                ${renderBadgeDeadlineHTML(item)}
            </div>
            <h4 style="font-size: 14px; font-weight: 800; color: var(--text-main); margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.posisi}</h4>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-size: 11px; font-weight: 600; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.perusahaan}</span>
                <span style="font-size: 10px; color: var(--text-muted); flex-shrink: 0;">${Number(item.totalKlikLamar) || 0} Pelamar</span>
            </div>
        </div>
    `).join('');
}

function tampilkanLoker(arrayData) {
    const container = document.getElementById("lokerContainer");
    const emptyState = document.getElementById("emptyState");
    const paginationContainer = document.getElementById("paginationContainer");
    if (!container) return;
    container.innerHTML = "";
    if (paginationContainer) paginationContainer.innerHTML = "";

    const sorted = [...arrayData].sort((a, b) => (b.isPin ? 1 : 0) - (a.isPin ? 1 : 0));

    if (sorted.length === 0) {
        emptyState?.classList.remove("hidden");
        return;
    }
    emptyState?.classList.add("hidden");

    const totalHalaman = Math.ceil(sorted.length / itemPerHalaman);
    if (halamanAktif > totalHalaman) halamanAktif = totalHalaman;
    if (halamanAktif < 1) halamanAktif = 1;

    const startIndex = (halamanAktif - 1) * itemPerHalaman;
    const dataHalamanIni = sorted.slice(startIndex, startIndex + itemPerHalaman);

    dataHalamanIni.forEach(item => {
        const profil = ambilProfilPT(item.perusahaan);
        const logoContent = profil.logoImg ? `<img src="${profil.logoImg}" alt="Logo">` : profil.logo;
        const verifiedIcon = (item.verified || profil.verified) ? `<span class="verified-badge">✔</span>` : '';
        const isClosed = cekApakahClosed(item);
        const jumlahPelamar = Number(item.totalKlikLamar) || 0;

        let badgeHTML = '';
        if (isClosed) badgeHTML = '<span class="badge-closed">Ditutup</span>';
        else if (riwayatLamaran.includes(String(item.id))) badgeHTML = '<span class="badge-applied">Terkirim</span>';
        else if (item.isPin) badgeHTML = '<span class="badge-new" style="background:#f59e0b;">Pin</span>';
        else if (item.isNew) badgeHTML = '<span class="badge-new">Baru</span>';

        const deadlineBadge = renderBadgeDeadlineHTML(item);

        const card = document.createElement("div");
        card.className = `loker-card ${isClosed ? 'closed' : ''}`;
        card.onclick = () => bukaDetail(item.id);

        card.innerHTML = `
            <div class="card-top-row">
                <div class="card-main-info">
                    <div class="card-top-info">
                        <span style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;">${badgeHTML} ${deadlineBadge} <span class="job-type-tag">${item.jenisKerja}</span> &bull; <span style="color:var(--color-primary); font-weight:700;">${item.pref || 'WFO'}</span></span>
                        <span>${item.waktu}</span>
                    </div>
                    <h2 class="loker-title">${item.posisi}</h2>
                </div>
                <div class="company-logo-box">${logoContent}</div>
            </div>
            <div class="card-company-row">
                <span class="company-name" onclick="event.stopPropagation(); bukaDetailPT('${String(item.perusahaan || '').replace(/'/g, "\\'")}');">
                    ${item.perusahaan} ${verifiedIcon}
                </span>
                <span style="font-size: 11px; font-weight: 800; color: #6d28d9; background: rgba(124, 58, 237, 0.1); padding: 2px 8px; border-radius: 6px; flex-shrink: 0;">
                    ${jumlahPelamar} Pelamar
                </span>
            </div>
            <div class="card-spec-grid">
                <div class="spec-item">${item.pendidikan}</div>
                <div class="spec-item">${item.kategori || 'Umum'}</div>
                <div class="spec-item">${item.wilayah}</div>
            </div>
        `;
        container.appendChild(card);
    });

    if (totalHalaman > 1 && paginationContainer) {
        for (let i = 1; i <= totalHalaman; i++) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `page-btn ${i === halamanAktif ? 'active' : ''}`;
            btn.innerText = i;
            btn.onclick = () => {
                halamanAktif = i;
                tampilkanLoker(sorted);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            };
            paginationContainer.appendChild(btn);
        }
    }
}

function dapatkanUrlPostingan(id) {
    const url = new URL(window.location.href);
    url.searchParams.set('id', String(id));
    url.hash = '';
    return url.toString();
}

function bukaDetail(id) {
    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (!item) return;

    const linkPostingan = dapatkanUrlPostingan(item.id);
    if (window.history && window.history.replaceState) {
        try {
            window.history.replaceState({ lokerId: item.id }, "", linkPostingan);
        } catch (_) {}
    }

    const profil = ambilProfilPT(item.perusahaan);
    const logoContent = profil.logoImg ? `<img src="${profil.logoImg}" alt="Logo">` : profil.logo;
    const verifiedIcon = (item.verified || profil.verified) ? `<span class="verified-badge">✔</span>` : '';
    const metaDeadline = ambilMetaDeadline(item);
    const isClosed = metaDeadline.isClosed;
    const isAlreadyApplied = riwayatLamaran.includes(String(item.id));
    const jumlahPelamar = Number(item.totalKlikLamar) || 0;
    const savedNama = bacaStorageAman("loker_nama") || "Pelamar";

    let modal = document.getElementById("detailModal");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "detailModal";
        document.body.appendChild(modal);
    }

    const deskripsiHTML = renderCeklisHijau(item.deskripsi, "Informasi deskripsi pekerjaan belum dicantumkan.");
    const benefitHTML = renderCeklisHijau(item.benefit, "Sesuai ketentuan perusahaan.");
    const syaratHTML = renderCeklisHijau(item.syarat, "Mengikuti ketentuan perusahaan.");
    const linkMaps = item.maps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.perusahaan + " " + item.wilayah)}`;

    const teksShareTemplate = `Informasi Lowongan Kerja 💼✨\n\n🏢 Perusahaan : ${item.perusahaan}\n👷‍♂️ Posisi : ${item.posisi}\n🎓 Pendidikan : ${item.pendidikan}\n⏳ Batas Lamaran : ${metaDeadline.detailText}\n\n💥 Kesempatan kerja untuk kamu yang ingin langsung kerja tanpa ribet!\n\n👉 Daftar sekarang sebelum kuota penuh\n${linkPostingan}`;
    const linkShareWA = `https://api.whatsapp.com/send?text=${encodeURIComponent(teksShareTemplate)}`;

    const targetEmail = item.email || "";
    const targetSubjek = item.subjekEmail || `Lamaran ${item.posisi} - ${savedNama}`;
    const bodyLamaranResmi = buatTemplateLamaranResmi(item.perusahaan, item.posisi);

    const linkEmail = `mailto:${targetEmail}?subject=${encodeURIComponent(targetSubjek)}&body=${encodeURIComponent(bodyLamaranResmi)}`;
    const targetWa = item.wa || "";
    const targetWebsite = (item.website || profil.website || "").trim();
    const targetFormLoker = (item.formLoker || "").trim();

    const isSaved = savedJobs.includes(String(item.id));
    const bookmarkBtnText = isSaved ? 'Tersimpan di Favorit' : 'Simpan ke Favorit';
    const bookmarkBtnClass = isSaved ? 'btn-bookmark-action saved' : 'btn-bookmark-action';

    let primaryApplyHTML = '';
    if (isClosed) {
        primaryApplyHTML = `
            <div style="text-align: center; background: #fee2e2; color: #b91c1c; padding: 12px; border-radius: 12px; font-weight: 800; font-size: 12px; border: 1px solid #fecaca;">
                LOWONGAN TELAH DITUTUP (EXPIRED)
            </div>
        `;
    } else {
        let btnWaHTML = targetWa ? `
            <a href="#" onclick="prosesLamarWhatsApp('${item.id}', '${targetWa}', '${encodeURIComponent(bodyLamaranResmi)}'); return false;" class="btn-apply-primary btn-wa-main">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                ${isAlreadyApplied ? 'Kirim Ulang via WhatsApp' : 'Lamar via WhatsApp'}
            </a>` : '';

        let btnEmailHTML = targetEmail ? `
            <a href="${linkEmail}" onclick="catatRiwayatLamaran('${item.id}', 'email')" class="btn-apply-primary btn-email-main">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                ${isAlreadyApplied ? 'Kirim Ulang via Email' : 'Lamar via Email'}
            </a>` : '';

        let btnWebHTML = targetWebsite ? `
            <a href="#" onclick="prosesLamarWebsite('${item.id}', '${targetWebsite.replace(/'/g, "\\'")}'); return false;" class="btn-apply-primary btn-web-main">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                ${isAlreadyApplied ? 'Buka Lagi Website Resmi PT' : 'Lamar via Website Resmi'}
            </a>` : '';

        let btnFormHTML = targetFormLoker ? `
            <a href="#" onclick="prosesLamarForm('${item.id}', '${targetFormLoker.replace(/'/g, "\\'")}'); return false;" class="btn-apply-primary btn-form-main">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                ${isAlreadyApplied ? 'Buka Lagi Form Loker' : 'Lamar via Form Loker'}
            </a>` : '';

        primaryApplyHTML = `<div class="primary-apply-stack">${btnWaHTML}${btnEmailHTML}${btnWebHTML}${btnFormHTML}</div>`;
    }

    const finalWebUrl = formatUrlAman(targetWebsite);
    const websiteLinkHTML = finalWebUrl
        ? `: <a href="${finalWebUrl}" target="_blank" rel="noopener noreferrer" onclick="catatRiwayatLamaran('${item.id}', 'web')" style="color:var(--color-primary); text-decoration:underline;">${targetWebsite}</a>`
        : ': -';

    const finalFormUrl = formatUrlAman(targetFormLoker);
    const formLokerLinkHTML = finalFormUrl
        ? `: <a href="${finalFormUrl}" target="_blank" rel="noopener noreferrer" onclick="catatRiwayatLamaran('${item.id}', 'form')" style="color:var(--color-primary); text-decoration:underline;">${targetFormLoker}</a>`
        : ': -';

    modal.innerHTML = `
        <div class="modal-content" onclick="event.stopPropagation()">
            <div class="detail-header">
                <div>
                    <div class="detail-company" onclick="tutupDetail(); bukaDetailPT('${String(item.perusahaan || '').replace(/'/g, "\\'")}');">
                        ${item.perusahaan} ${verifiedIcon}
                    </div>
                    <div class="detail-job-title">${item.posisi} ${isClosed ? '<span class="badge-closed">Ditutup</span>' : (isAlreadyApplied ? '<span class="badge-applied">Sudah Dilamar</span>' : '')}</div>
                    <div style="margin-top:6px;">${renderBadgeDeadlineHTML(item)}</div>
                </div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div class="detail-logo-box">${logoContent}</div>
                    <button type="button" onclick="tutupDetail()" class="modal-close-btn">&times;</button>
                </div>
            </div>

            <button type="button" onclick="toggleBookmark('${item.id}')" id="modalBookmarkBtn" class="${bookmarkBtnClass}" style="width: 100%; margin-bottom: 14px;">
                ${bookmarkBtnText}
            </button>

            <div class="section-box-title" style="margin-top: 0;">Ringkasan Lowongan</div>
            <div class="summary-table">
                <div class="summary-row"><div class="summary-label">Kategori</div><div class="summary-value">: ${item.kategori || 'Umum'}</div></div>
                <div class="summary-row"><div class="summary-label">Tipe & Sistem</div><div class="summary-value">: ${item.jenisKerja} (${item.pref || 'WFO'})</div></div>
                <div class="summary-row"><div class="summary-label">Pendidikan</div><div class="summary-value">: ${item.pendidikan}</div></div>
                <div class="summary-row"><div class="summary-label">Lokasi</div><div class="summary-value">: ${item.wilayah}</div></div>
                <div class="summary-row"><div class="summary-label">Batas Lamaran</div><div class="summary-value" style="color: ${metaDeadline.color}; font-weight: 800;">: ${metaDeadline.detailText}</div></div>
                <div class="summary-row"><div class="summary-label">Total Pelamar</div><div class="summary-value" style="color: #6d28d9; font-weight: 800;">: ${jumlahPelamar} Orang telah melamar</div></div>
            </div>

            <div class="section-box-title">Deskripsi Pekerjaan</div>
            <div class="detail-info-card">${deskripsiHTML}</div>

            <div class="section-box-title">Benefit & Fasilitas</div>
            <div class="detail-benefit-card">${benefitHTML}</div>

            <div class="section-box-title">Kualifikasi Persyaratan</div>
            <div class="detail-kualifikasi-card">${syaratHTML}</div>

            <div class="section-box-title">Kontak & Alamat</div>
            <div class="apply-box">
                <div class="apply-row"><div class="apply-label">Email</div><div class="apply-val">: ${targetEmail || '-'}</div></div>
                <div class="apply-row"><div class="apply-label">WhatsApp</div><div class="apply-val">: ${targetWa || '-'}</div></div>
                <div class="apply-row"><div class="apply-label">Website</div><div class="apply-val">${websiteLinkHTML}</div></div>
                <div class="apply-row"><div class="apply-label">Form Loker</div><div class="apply-val">${formLokerLinkHTML}</div></div>
            </div>

            <div class="safety-banner-box">
                Peringatan Keamanan: Proses rekrutmen tidak dipungut biaya apa pun. Waspada terhadap penipuan berkedok biaya administrasi, seragam, atau akomodasi perjalanan.
            </div>

            <div class="modal-action-section">
                ${primaryApplyHTML}

                <div class="secondary-tools-grid">
                    <button type="button" onclick="bukaGeneratorPesanHRD('${String(item.posisi || '').replace(/'/g, "\\'")}', '${String(item.perusahaan || '').replace(/'/g, "\\'")}')" class="btn-tool-outline">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                        <span>Templat Chat</span>
                    </button>
                    <a href="${linkMaps}" target="_blank" class="btn-tool-outline">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                        <span>Rute Maps</span>
                    </a>
                    <a href="${linkShareWA}" target="_blank" class="btn-tool-outline">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                        <span>Bagikan WA</span>
                    </a>
                    <button type="button" onclick="salinTautanLowongan('${linkPostingan}')" class="btn-tool-outline">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        <span>Salin Link</span>
                    </button>
                </div>

                <button type="button" onclick="laporLowonganPalsu('${String(item.perusahaan || '').replace(/'/g, "\\'")}', '${String(item.posisi || '').replace(/'/g, "\\'")}')" class="btn-report-subtle">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                    Laporkan Lowongan Bermasalah
                </button>
            </div>
        </div>
    `;
    modal.onclick = () => tutupDetail();
    modal.style.display = "flex";
}

function salinTautanLowongan(url) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => {
            tampilkanNotifToast("Link postingan loker berhasil disalin!");
        }).catch(() => {
            bukaCustomPopup({
                judul: "Salin Link Lowongan",
                isiHTML: `<input type="text" class="custom-popup-input" value="${url}" readonly onclick="this.select()">`,
                tombolBatal: "",
                tombolOk: "Tutup"
            });
        });
    } else {
        bukaCustomPopup({
            judul: "Salin Link Lowongan",
            isiHTML: `<input type="text" class="custom-popup-input" value="${url}" readonly onclick="this.select()">`,
            tombolBatal: "",
            tombolOk: "Tutup"
        });
    }
}

function bukaGeneratorPesanHRD(posisi, perusahaan) {
    const templatePesan = buatTemplateLamaranResmi(perusahaan, posisi);
    if (navigator.clipboard) {
        navigator.clipboard.writeText(templatePesan).then(() => {
            tampilkanNotifToast("Templat surat lamaran HRD berhasil disalin!");
        }).catch(() => {
            bukaCustomPopup({
                judul: "Templat Surat Lamaran HRD",
                isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${templatePesan}</textarea>`,
                tombolBatal: "",
                tombolOk: "Tutup"
            });
        });
    } else {
        bukaCustomPopup({
            judul: "Templat Surat Lamaran HRD",
            isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${templatePesan}</textarea>`,
            tombolBatal: "",
            tombolOk: "Tutup"
        });
    }
}

function laporLowonganPalsu(perusahaan, posisi) {
    const isiModal = `
        <div class="custom-popup-info-box">
            <div><strong>Perusahaan:</strong> ${perusahaan}</div>
            <div><strong>Posisi:</strong> ${posisi}</div>
        </div>
        <div style="font-size: 11px; font-weight: 800; color: var(--text-muted); margin-bottom: 6px; text-transform: uppercase;">Pilih atau Tulis Alasan:</div>
        <div class="custom-popup-chips">
            <button type="button" class="popup-reason-chip" onclick="pilihChipAlasanLapor(this, 'Lowongan sudah tutup / kuota penuh')">Sudah Tutup</button>
            <button type="button" class="popup-reason-chip" onclick="pilihChipAlasanLapor(this, 'Nomor WhatsApp / Email HRD tidak aktif')">Kontak Tidak Aktif</button>
            <button type="button" class="popup-reason-chip" onclick="pilihChipAlasanLapor(this, 'Indikasi penipuan / pungutan biaya')">Indikasi Penipuan</button>
            <button type="button" class="popup-reason-chip" onclick="pilihChipAlasanLapor(this, 'Informasi gaji atau lokasi tidak sesuai')">Info Tidak Sesuai</button>
        </div>
        <textarea id="inputAlasanLapor" class="custom-popup-textarea" placeholder="Tulis detail alasan pelaporan di sini..."></textarea>
    `;

    bukaCustomPopup({
        judul: "Laporkan Lowongan Bermasalah",
        tipe: "danger",
        isiHTML: isiModal,
        tombolBatal: "Batal",
        tombolOk: "Kirim Laporan",
        kelasTombolOk: "btn-popup-danger",
        onConfirm: () => {
            const alasan = document.getElementById("inputAlasanLapor")?.value.trim();
            if (!alasan) {
                tampilkanNotifToast("Pilih atau tulis alasan pelaporan terlebih dahulu!");
                return false;
            }
            const waAdmin = "6282310488401";
            const pesanLaporan = `*LAPORAN LOKER BERMASALAH*\n\nPerusahaan: ${perusahaan}\nPosisi: ${posisi}\nAlasan: ${alasan}`;
            window.open(`https://wa.me/${waAdmin}?text=${encodeURIComponent(pesanLaporan)}`, '_blank');
            tampilkanNotifToast("Mengarahkan laporan ke WhatsApp Admin...");
            return true;
        }
    });
}

function kirimWA(nomorWA, pesanEncoded) {
    window.open(`https://wa.me/${nomorWA}?text=${encodeURIComponent(decodeURIComponent(pesanEncoded))}`, '_blank');
}

function tutupDetail() {
    const modal = document.getElementById("detailModal");
    if (modal) modal.style.display = "none";

    const cleanUrl = new URL(window.location.href);
    if (cleanUrl.searchParams.has('id')) {
        cleanUrl.searchParams.delete('id');
        if (window.history && window.history.replaceState) {
            try {
                window.history.replaceState({}, "", cleanUrl.toString());
            } catch (_) {}
        }
    }
}

function tampilkanNotifToast(pesan) {
    let toast = document.getElementById("toastNotif");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "toastNotif";
        toast.style.cssText = "position:fixed; bottom:76px; left:50%; transform:translateX(-50%); background:#0f172a; color:#fff; padding:10px 18px; border-radius:12px; font-size:12px; font-weight:800; z-index:9999; border:1px solid var(--border-color); box-shadow:var(--shadow-brutal-sm); transition: opacity 0.3s ease; text-align:center; max-width:90vw; pointer-events:none;";
        document.body.appendChild(toast);
    }
    toast.innerText = pesan;
    toast.style.opacity = "1";
    setTimeout(() => { toast.style.opacity = "0"; }, 2200);
}

function resetPencarianPT() {
    const input = document.getElementById("searchPtInput");
    if (input) input.value = "";
    renderDirektoriPT();
}

function renderDirektoriPT() {
    const container = document.getElementById("direktoriPtContainer");
    if (!container) return;

    const kw = (document.getElementById("searchPtInput")?.value || "").trim().toLowerCase();
    const listFiltered = window.dataProfilPT.filter(pt => {
        if (!kw) return true;
        return (pt.nama || "").toLowerCase().includes(kw) ||
               (pt.industri || "").toLowerCase().includes(kw) ||
               (pt.alamat || "").toLowerCase().includes(kw);
    });

    if (listFiltered.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.5rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Perusahaan tidak ditemukan.</div>`;
        return;
    }

    container.innerHTML = listFiltered.map(pt => {
        const logoContent = pt.logoImg ? `<img src="${pt.logoImg}" alt="Logo">` : (pt.logo || String(pt.nama || "PT").substring(0, 2).toUpperCase());
        const verifiedIcon = pt.verified ? `<span class="verified-badge">✔</span>` : '';
        return `
            <div onclick="bukaDetailPT('${String(pt.nama || '').replace(/'/g, "\\'")}')" style="background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 14px; padding: 14px 16px; margin-bottom: 10px; box-shadow: var(--shadow-brutal); cursor: pointer; display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                    <div class="company-logo-box" style="width: 40px; height: 40px; font-size: 13px; flex-shrink: 0;">${logoContent}</div>
                    <div style="min-width: 0;">
                        <h3 style="font-size: 14px; font-weight: 800; color: var(--text-main); display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                            ${pt.nama} ${verifiedIcon}
                        </h3>
                        <div style="font-size: 11px; color: var(--text-muted); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${pt.industri || 'Umum'} &bull; ${pt.alamat || 'Bandung Raya'}</div>
                    </div>
                </div>
                <span style="font-size: 12px; font-weight: 700; color: var(--color-primary); flex-shrink: 0; margin-left: 8px;">Detail &rarr;</span>
            </div>
        `;
    }).join('');
}

function bukaDetailPT(namaPerusahaan) {
    const pt = window.dataProfilPT.find(p => (p.nama || "").toLowerCase() === String(namaPerusahaan || "").toLowerCase());
    if (!pt) return;

    const logoContent = pt.logoImg ? `<img src="${pt.logoImg}" alt="Logo">` : pt.logo;
    const verifiedIcon = pt.verified ? `<span class="verified-badge">✔</span>` : '';
    const lokerPtList = window.dataLoker.filter(l => (l.perusahaan || "").toLowerCase() === String(pt.nama || "").toLowerCase());

    let daftarLokerHTML = lokerPtList.length > 0 ? lokerPtList.map(loker => `
        <div onclick="tutupDetail(); bukaDetail('${loker.id}')" style="background: var(--summary-bg); border: 1px solid var(--border-color); padding: 10px 12px; border-radius: 10px; margin-top: 8px; cursor: pointer; display: flex; justify-content: space-between; align-items: center;">
            <div>
                <div style="font-size: 13px; font-weight: 800; color: var(--text-main);">${loker.posisi}</div>
                <div style="font-size: 11px; color: var(--color-primary); font-weight: 600; margin-top: 2px;">${loker.wilayah} &bull; ${ambilMetaDeadline(loker).badgeText}</div>
            </div>
            <span style="font-size: 11px; color: var(--color-primary); font-weight: 800;">Lamar &rarr;</span>
        </div>
    `).join('') : `<p style="font-size: 12px; color: var(--text-muted); font-style: italic; margin-top: 6px;">Belum ada lowongan aktif saat ini.</p>`;

    const webPt = (pt.website || "").trim();
    const finalWebPt = formatUrlAman(webPt);
    const webPtHTML = finalWebPt
        ? `: <a href="${finalWebPt}" target="_blank" rel="noopener noreferrer" style="color: var(--color-primary); text-decoration: underline;">${webPt}</a>`
        : ': -';

    let modal = document.getElementById("detailModal");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "detailModal";
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div class="modal-content" onclick="event.stopPropagation()">
            <div class="detail-header">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <div class="detail-logo-box">${logoContent}</div>
                    <div>
                        <h3 style="font-size: 16px; font-weight: 800; color: var(--text-main); display: flex; align-items: center; gap: 5px;">
                            ${pt.nama} ${verifiedIcon}
                        </h3>
                        <span style="font-size: 11px; color: var(--color-primary); font-weight: 700;">${pt.industri || 'Umum'} &bull; ${pt.jumlahPegawai || '10 - 50 pegawai'}</span>
                    </div>
                </div>
                <button type="button" onclick="tutupDetail()" class="modal-close-btn">&times;</button>
            </div>

            <div class="section-box-title" style="margin-top: 0;">Tentang Perusahaan</div>
            <div class="detail-info-card">${pt.profilPt || 'Perusahaan mitra terpercaya.'}</div>

            <div class="section-box-title">Informasi Kontak & Lokasi</div>
            <div class="apply-box">
                <div class="apply-row"><div class="apply-label">Alamat</div><div class="apply-val">: ${pt.alamat || '-'}</div></div>
                <div class="apply-row"><div class="apply-label">Email</div><div class="apply-val">: ${pt.email || '-'}</div></div>
                <div class="apply-row"><div class="apply-label">Website</div><div class="apply-val">${webPtHTML}</div></div>
                <div class="apply-row"><div class="apply-label">WhatsApp</div><div class="apply-val">: ${pt.wa || '-'}</div></div>
            </div>

            <div class="section-box-title">Lowongan Terbuka (${lokerPtList.length})</div>
            ${daftarLokerHTML}
        </div>
    `;
    modal.onclick = () => tutupDetail();
    modal.style.display = "flex";
}

function jalankanFilter() {
    const hasil = window.dataLoker.filter(item => {
        const isClosed = cekApakahClosed(item);
        const isApplied = riwayatLamaran.includes(String(item.id));

        let statusMatch = true;
        if (selectedStatus === "Buka" || selectedStatus === "Aktif") statusMatch = !isClosed;
        else if (selectedStatus === "Tutup") statusMatch = isClosed;
        else if (selectedStatus === "Sudah Dilamar") statusMatch = isApplied;
        else if (selectedStatus === "Belum Dilamar") statusMatch = !isApplied && !isClosed;

        const prefMatch = selectedPref === "Semua" || (item.pref && item.pref.toLowerCase() === selectedPref.toLowerCase());
        const jenisMatch = selectedJenisKerja === "Semua" || (item.jenisKerja && item.jenisKerja.toLowerCase() === selectedJenisKerja.toLowerCase());
        const lokasiMatch = selectedLokasi === "Semua" || (item.wilayah && item.wilayah.toLowerCase().includes(selectedLokasi.toLowerCase()));
        const pendidikanMatch = selectedPendidikan === "Semua" || (item.pendidikan && item.pendidikan.toLowerCase().includes(selectedPendidikan.toLowerCase()));

        const searchMatch = !keywordPencarian ||
            (item.posisi && item.posisi.toLowerCase().includes(keywordPencarian)) ||
            (item.perusahaan && item.perusahaan.toLowerCase().includes(keywordPencarian)) ||
            (item.wilayah && item.wilayah.toLowerCase().includes(keywordPencarian)) ||
            (item.kategori && item.kategori.toLowerCase().includes(keywordPencarian)) ||
            (item.pendidikan && item.pendidikan.toLowerCase().includes(keywordPencarian));

        return statusMatch && prefMatch && jenisMatch && lokasiMatch && pendidikanMatch && searchMatch;
    });

    tampilkanLoker(hasil);
}

window.gantiTabNavigasi = gantiTabNavigasi;
window.toggleHamburgerMenu = toggleHamburgerMenu;
window.tutupHamburgerMenu = tutupHamburgerMenu;
window.bukaFilterModal = bukaFilterModal;
window.tutupFilterModal = tutupFilterModal;
window.pilihFilterChip = pilihFilterChip;
window.terapkanFilterModal = terapkanFilterModal;
window.jalankanPencarianUtama = jalankanPencarianUtama;
window.resetSemuaFilter = resetSemuaFilter;
window.bukaDetail = bukaDetail;
window.tutupDetail = tutupDetail;
window.kirimWA = kirimWA;
window.toggleBookmark = toggleBookmark;
window.simpanProfilPelamar = simpanProfilPelamar;
window.toggleDarkMode = toggleDarkMode;
window.bukaDetailPT = bukaDetailPT;
window.renderDirektoriPT = renderDirektoriPT;
window.resetPencarianPT = resetPencarianPT;
window.bukaGeneratorPesanHRD = bukaGeneratorPesanHRD;
window.laporLowonganPalsu = laporLowonganPalsu;
window.bukaPopupTambahGrupWA = bukaPopupTambahGrupWA;
window.hapusGrupWADinamis = hapusGrupWADinamis;
window.pilihChipAlasanLapor = pilihChipAlasanLapor;
window.tutupCustomPopup = tutupCustomPopup;
window.salinTautanLowongan = salinTautanLowongan;
window.prosesLamarWhatsApp = prosesLamarWhatsApp;
window.prosesLamarWebsite = prosesLamarWebsite;
window.prosesLamarForm = prosesLamarForm;
window.catatRiwayatLamaran = catatRiwayatLamaran;
window.catatStatistikKlikLamar = catatStatistikKlikLamar;
window.ambilProfilPT = ambilProfilPT;
window.tampilkanNotifToast = tampilkanNotifToast;
window.bukaCustomPopup = bukaCustomPopup;
window.ambilMetaDeadline = ambilMetaDeadline;
window.tampilkanWelcomePopupOtomatis = tampilkanWelcomePopupOtomatis;
