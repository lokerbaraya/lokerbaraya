// admin.js (Versi Aman Anti-Blank + Diagnostik Error + Helper Ceklis Hijau + Template Khusus Deskripsi + Link Form Loker + Badge Deadline Otomatis)
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const MAKS_UKURAN_LOGO_BYTES = 400 * 1024;
const STORAGE_KEY_DRAFT_LOKER = "lokerbaraya_admin_draft_tambah_v1";
const STORAGE_KEY_TEMPLATE_DESKRIPSI = "lokerbaraya_admin_template_deskripsi_v1";

let modeKelolaAdmin = "tambah";
let ptSedangDiedit = null;
let lokerSedangDiedit = null;
let timerAutosaveDraft = null;
let adminLokerStatusFilter = "all";
let kataKunciCariPtTambah = "";
let adminPtSearchKeyword = "";
let adminSearchKeyword = "";

// =========================================
// ANTISIPASI LAYAR HITAM: TANGKAP ERROR JS AGAR TIDAK BLANK
// =========================================
function tampilkanBannerErrorLayar(judul, pesan) {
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
                <span>⚠️ ${escapeHTML(judul)}</span>
                <button type="button" onclick="this.parentElement.parentElement.remove()" style="background:#ef4444;color:#fff;border:none;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:800;cursor:pointer;">Tutup</button>
            </div>
            <div style="font-weight:600;color:#7f1d1d;">${escapeHTML(pesan)}</div>
        `;
    } catch (_) {
        // abaikan jika DOM belum siap
    }
}

window.addEventListener("error", (event) => {
    const msg = event?.message || "Terjadi error skrip";
    const src = event?.filename ? ` (${event.filename.split("/").pop()}:${event.lineno || 0})` : "";
    tampilkanBannerErrorLayar("Error JavaScript", msg + src);
});

window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason?.message || String(event?.reason || "Promise gagal");
    tampilkanBannerErrorLayar("Error Async / Module", reason);
});

// =========================================
// HELPER CEKLIS HIJAU (SEPERTI DETAIL KUALIFIKASI)
// =========================================
function renderDaftarCeklisHijauHTML(syaratInput) {
    const list = Array.isArray(syaratInput)
        ? syaratInput.map(s => String(s || "").trim()).filter(Boolean)
        : String(syaratInput || "").split("\n").map(s => s.trim()).filter(Boolean);

    if (list.length === 0) return "";

    const itemsHTML = list.map(poin => `
        <div class="loker-check-item" style="display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:1.45;color:var(--text-main);">
            <span class="loker-check-icon" aria-hidden="true" style="width:18px;height:18px;min-width:18px;border-radius:999px;background:#dcfce7;color:#16a34a;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;margin-top:1px;">✓</span>
            <span style="flex:1;word-break:break-word;">${escapeHTML(poin)}</span>
        </div>
    `).join("");

    return `<div class="loker-check-list" style="display:flex;flex-direction:column;gap:7px;">${itemsHTML}</div>`;
}

// =========================================
// TEMPLATE DESKRIPSI PEKERJAAN (HANYA ISI DESKRIPSI + AUTO-SAVE)
// =========================================
const PRESET_DESKRIPSI_BAWAAN = [
    {
        id: "preset-operator",
        label: "Operator Pabrik",
        deskripsi: "Menjalankan proses produksi sesuai standar operasional perusahaan (SOP), menjaga kualitas hasil produksi, serta memastikan area kerja tetap rapi dan aman.",
        color: "#1d4ed8"
    },
    {
        id: "preset-admin",
        label: "Staff Admin",
        deskripsi: "Mengelola input data harian, pengarsipan dokumen administrasi, pembuatan laporan operasional, serta koordinasi antar divisi.",
        color: "#0284c7"
    },
    {
        id: "preset-fnb",
        label: "Crew F&B",
        deskripsi: "Melayani pelanggan dengan ramah, mengoperasikan mesin kasir (POS), menyiapkan pesanan sesuai standar resep, serta menjaga kebersihan area outlet.",
        color: "#ea580c"
    }
];

function muatDaftarTemplateDeskripsi() {
    let tersimpan = [];
    try {
        const raw = localStorage.getItem(STORAGE_KEY_TEMPLATE_DESKRIPSI);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) tersimpan = parsed;
    } catch (_) {
        tersimpan = [];
    }

    const daftarGabungan = [...PRESET_DESKRIPSI_BAWAAN];
    tersimpan.forEach((item, idx) => {
        if (!item || !String(item.deskripsi || "").trim()) return;
        const deskClean = String(item.deskripsi).trim();
        const sudahAda = daftarGabungan.some(d => d.deskripsi.trim().toLowerCase() === deskClean.toLowerCase());
        if (!sudahAda) {
            daftarGabungan.push({
                id: item.id || `custom-desk-${idx}`,
                label: item.label || buatLabelTemplateDeskripsi(deskClean),
                deskripsi: deskClean,
                color: item.color || "#0f766e"
            });
        }
    });
    return daftarGabungan;
}

function buatLabelTemplateDeskripsi(deskripsiText) {
    const kata = String(deskripsiText || "")
        .replace(/\s+/g, " ")
        .trim()
        .split(" ")
        .filter(Boolean)
        .slice(0, 3)
        .join(" ");
    return kata || "Template Deskripsi";
}

function simpanDeskripsiKeTemplateOtomatis(teksDeskripsi, judulPosisi = "") {
    const bersih = String(teksDeskripsi || "").trim();
    if (bersih.length < 10) return false;

    const semua = muatDaftarTemplateDeskripsi();
    const sudahAda = semua.some(item => item.deskripsi.trim().toLowerCase() === bersih.toLowerCase());
    if (sudahAda) return false;

    let tersimpan = [];
    try {
        const raw = localStorage.getItem(STORAGE_KEY_TEMPLATE_DESKRIPSI);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) tersimpan = parsed;
    } catch (_) {
        tersimpan = [];
    }

    const labelBaru = (judulPosisi || "").trim()
        ? `${judulPosisi.trim().split(" ").slice(0, 2).join(" ")} (Desk)`
        : buatLabelTemplateDeskripsi(bersih);

    tersimpan.push({
        id: "desk-" + Date.now(),
        label: labelBaru,
        deskripsi: bersih,
        color: "#0f766e"
    });

    try {
        localStorage.setItem(STORAGE_KEY_TEMPLATE_DESKRIPSI, JSON.stringify(tersimpan.slice(-20)));
    } catch (_) {
        // abaikan jika storage penuh
    }

    renderBarTemplateDeskripsi();
    return true;
}

function renderBarTemplateDeskripsi() {
    const presetBar = document.getElementById("adminTambahPresetToolbar");
    if (!presetBar) return;

    const daftar = muatDaftarTemplateDeskripsi();
    const buttonsHTML = daftar.map((tpl, index) => `
        <button type="button" onclick="terapkanPresetLokerAdmin(${index})" class="btn-mini-admin admin-btn-compact" style="background:${escapeHTML(tpl.color || '#1d4ed8')};" title="${escapeHTML(tpl.deskripsi)}">
            + ${escapeHTML(tpl.label)}
        </button>
    `).join("");

    presetBar.innerHTML = `
        <span style="font-size:10px;font-weight:800;color:var(--text-muted);text-transform:uppercase;">Template Deskripsi:</span>
        ${buttonsHTML}
    `;
}

function terapkanPresetLokerAdmin(indexOrKode) {
    const daftar = muatDaftarTemplateDeskripsi();
    let tpl = null;

    if (typeof indexOrKode === "number") {
        tpl = daftar[indexOrKode];
    } else if (typeof indexOrKode === "string") {
        tpl = daftar.find(d => d.id.includes(indexOrKode) || d.label.toLowerCase().includes(indexOrKode.toLowerCase()));
    }

    if (!tpl || !tpl.deskripsi) return;

    const deskEl = document.getElementById("adminDeskripsi");
    if (deskEl) {
        deskEl.value = tpl.deskripsi;
        deskEl.dispatchEvent(new Event("input", { bubbles: true }));
    }

    simpanDraftFormTambahKeStorage();
    notifAman(`Deskripsi "${tpl.label}" diterapkan!`);
}

function escapeHTML(str = "") {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeJsArg(str = "") {
    return String(str)
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/"/g, "&quot;")
        .replace(/\n/g, " ")
        .replace(/\r/g, "");
}

function notifAman(pesan) {
    if (typeof window.tampilkanNotifToast === "function") {
        window.tampilkanNotifToast(pesan);
    } else {
        console.log("[Notif]", pesan);
    }
}

function popupAman(opts) {
    if (typeof window.bukaCustomPopup === "function") {
        window.bukaCustomPopup(opts);
    } else {
        alert((opts.judul ? opts.judul + "\n\n" : "") + (typeof opts.isiHTML === "string" ? opts.isiHTML.replace(/<[^>]+>/g, "") : ""));
    }
}

function tutupPopupAman() {
    if (typeof window.tutupCustomPopup === "function") {
        window.tutupCustomPopup();
    }
}

function pastikanFirebaseSiap() {
    try {
        if ((!window.auth || !window.db) && window.firebaseConfig) {
            const app = getApps().length > 0 ? getApps()[0] : initializeApp(window.firebaseConfig);
            window.db = getFirestore(app);
            window.auth = getAuth(app);
        }
    } catch (err) {
        console.warn("Firebase init warning:", err);
    }
    return { auth: window.auth, db: window.db };
}

function cekSesiAdminAktif() {
    const { auth, db } = pastikanFirebaseSiap();
    if (!window.isAdminLoggedIn || !auth || !auth.currentUser || !db) {
        notifAman("Sesi admin tidak aktif atau sudah habis. Silakan login ulang!");
        if (typeof bukaLoginAdmin === "function") bukaLoginAdmin();
        return null;
    }
    return { auth, db, user: auth.currentUser };
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function hitungTanggalTambahHari(jumlahHari) {
    const tgl = new Date();
    tgl.setDate(tgl.getDate() + jumlahHari);
    return tgl.toISOString().split('T')[0];
}

// =========================================
// LOGIKA & BADGE DEADLINE OTOMATIS
// =========================================
function normalisasiTanggalDeadline(rawDeadline) {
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

function hitungSelisihHariDeadline(deadlineStr) {
    const iso = normalisasiTanggalDeadline(deadlineStr);
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;

    const todayIso = new Date().toISOString().split("T")[0];
    const [y1, m1, d1] = todayIso.split("-").map(Number);
    const [y2, m2, d2] = iso.split("-").map(Number);

    const utcToday = Date.UTC(y1, m1 - 1, d1);
    const utcTarget = Date.UTC(y2, m2 - 1, d2);
    return Math.round((utcTarget - utcToday) / 86400000);
}

function cekStatusKedaluwarsaAdmin(item) {
    if (!item || item.buka === false) return true;
    const sisaHari = hitungSelisihHariDeadline(item.deadline);
    if (sisaHari === null) return false; // tidak ada deadline atau teks bebas -> tidak kedaluwarsa otomatis
    return sisaHari < 0;
}

function getInfoDeadlineBadge(item) {
    const isClosedManual = item?.buka === false;
    const sisaHari = hitungSelisihHariDeadline(item?.deadline);
    const iso = normalisasiTanggalDeadline(item?.deadline);

    if (isClosedManual) {
        return {
            isClosed: true,
            hasDeadline: Boolean(iso),
            label: "Tutup",
            teksExp: iso ? `Exp: ${iso}` : "Tanpa Deadline",
            bg: "#fee2e2",
            color: "#b91c1c",
            border: "#fecaca"
        };
    }

    if (!iso || sisaHari === null) {
        return {
            isClosed: false,
            hasDeadline: false,
            label: "Tanpa Deadline",
            teksExp: "Tanpa Deadline",
            bg: "#f0fdf4",
            color: "#15803d",
            border: "#bbf7d0"
        };
    }

    if (sisaHari < 0) {
        return {
            isClosed: true,
            hasDeadline: true,
            label: "Kedaluwarsa",
            teksExp: `Exp: ${iso}`,
            bg: "#fee2e2",
            color: "#b91c1c",
            border: "#fecaca"
        };
    }

    if (sisaHari === 0) {
        return {
            isClosed: false,
            hasDeadline: true,
            label: "Deadline Hari Ini",
            teksExp: `Exp: ${iso} (Hari ini)`,
            bg: "#ffedd5",
            color: "#c2410c",
            border: "#fed7aa"
        };
    }

    if (sisaHari <= 3) {
        return {
            isClosed: false,
            hasDeadline: true,
            label: `H-${sisaHari} Deadline`,
            teksExp: `Exp: ${iso} (H-${sisaHari})`,
            bg: "#fef3c7",
            color: "#b45309",
            border: "#fde68a"
        };
    }

    return {
        isClosed: false,
        hasDeadline: true,
        label: `Batas ${iso}`,
        teksExp: `Exp: ${iso} (${sisaHari} hr lagi)`,
        bg: "#eff6ff",
        color: "#1d4ed8",
        border: "#bfdbfe"
    };
}

function setDeadlineCepatForm(targetInputId, jumlahHari) {
    const el = document.getElementById(targetInputId);
    if (!el) return;
    if (!jumlahHari) {
        el.value = "";
    } else {
        el.value = hitungTanggalTambahHari(jumlahHari);
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    jadwalkanAutosaveDraft();
}

// =========================================
// AUTOSAVE DRAFT, AUTO-SIMPAN TEMPLATE DESKRIPSI & PENCARIAN PT INSTAN
// =========================================
function ambilDataFormTambahLoker() {
    return {
        pilihanPt: document.getElementById("adminPilihanPt")?.value || "",
        perusahaan: document.getElementById("adminPerusahaan")?.value || "",
        logoText: document.getElementById("adminLogoText")?.value || "",
        logoData: document.getElementById("adminLogoData")?.value || "",
        posisi: document.getElementById("adminPosisi")?.value || "",
        wilayah: document.getElementById("adminWilayah")?.value || "",
        maps: document.getElementById("adminMaps")?.value || "",
        jenisKerja: document.getElementById("adminJenisKerja")?.value || "Full Time",
        prefKerja: document.getElementById("adminPrefKerja")?.value || "WFO",
        deadline: document.getElementById("adminDeadline")?.value || "",
        pendidikanSelect: document.getElementById("adminPendidikanSelect")?.value || "SMA/SMK Sederajat",
        pendidikanManual: document.getElementById("adminPendidikanManual")?.value || "",
        kategoriSelect: document.getElementById("adminKategoriSelect")?.value || "",
        kategoriManual: document.getElementById("adminKategoriManual")?.value || "",
        syarat: document.getElementById("adminSyarat")?.value || "",
        deskripsi: document.getElementById("adminDeskripsi")?.value || "",
        benefit: document.getElementById("adminBenefit")?.value || "",
        email: document.getElementById("adminEmail")?.value || "",
        subjekEmail: document.getElementById("adminSubjekEmail")?.value || "",
        wa: document.getElementById("adminWa")?.value || "",
        website: document.getElementById("adminWebsite")?.value || "",
        formLoker: document.getElementById("adminFormLoker")?.value || "",
        checkBuka: document.getElementById("adminCheckBuka")?.checked ?? true,
        checkPin: document.getElementById("adminCheckPin")?.checked ?? false,
        checkVerified: document.getElementById("adminCheckVerified")?.checked ?? false,
        updatedAt: Date.now()
    };
}

function adaIsiDraftBermakna(draft) {
    if (!draft || typeof draft !== "object") return false;
    return Boolean(
        (draft.perusahaan || "").trim() ||
        (draft.posisi || "").trim() ||
        (draft.wilayah || "").trim() ||
        (draft.syarat || "").trim() ||
        (draft.deskripsi || "").trim() ||
        (draft.benefit || "").trim() ||
        (draft.email || "").trim() ||
        (draft.wa || "").trim() ||
        (draft.website || "").trim() ||
        (draft.formLoker || "").trim()
    );
}

function simpanDraftFormTambahKeStorage() {
    const editId = document.getElementById("adminEditId")?.value.trim();
    if (editId) return;

    const draft = ambilDataFormTambahLoker();
    const statusEl = document.getElementById("adminDraftStatusText");

    try {
        if (!adaIsiDraftBermakna(draft)) {
            localStorage.removeItem(STORAGE_KEY_DRAFT_LOKER);
            if (statusEl) statusEl.innerText = "Autosave aktif";
            return;
        }
        localStorage.setItem(STORAGE_KEY_DRAFT_LOKER, JSON.stringify(draft));
        if (statusEl) {
            const jam = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
            statusEl.innerText = `Draft ${jam}`;
        }
    } catch (_) {
        if (statusEl) statusEl.innerText = "Autosave penuh";
    }
}

function jadwalkanAutosaveDraft() {
    clearTimeout(timerAutosaveDraft);
    timerAutosaveDraft = setTimeout(() => {
        simpanDraftFormTambahKeStorage();
    }, 350);
}

function hapusDraftFormTambahDariStorage() {
    try {
        localStorage.removeItem(STORAGE_KEY_DRAFT_LOKER);
    } catch (_) {
        // abaikan
    }
    const statusEl = document.getElementById("adminDraftStatusText");
    if (statusEl) statusEl.innerText = "Autosave aktif";
}

function pulihkanDraftFormTambahJikaAda() {
    const editId = document.getElementById("adminEditId")?.value.trim();
    if (editId) return false;

    let raw = null;
    try {
        raw = localStorage.getItem(STORAGE_KEY_DRAFT_LOKER);
    } catch (_) {
        return false;
    }
    if (!raw) return false;

    try {
        const draft = JSON.parse(raw);
        if (!adaIsiDraftBermakna(draft)) return false;

        if (document.getElementById("adminPilihanPt") && draft.pilihanPt) {
            document.getElementById("adminPilihanPt").value = draft.pilihanPt;
        }
        if (document.getElementById("adminPerusahaan")) document.getElementById("adminPerusahaan").value = draft.perusahaan || "";
        if (document.getElementById("adminLogoText")) document.getElementById("adminLogoText").value = draft.logoText || "";
        if (document.getElementById("adminLogoData")) document.getElementById("adminLogoData").value = draft.logoData || "";
        if (document.getElementById("adminPosisi")) document.getElementById("adminPosisi").value = draft.posisi || "";
        if (document.getElementById("adminWilayah")) document.getElementById("adminWilayah").value = draft.wilayah || "";
        if (document.getElementById("adminMaps")) document.getElementById("adminMaps").value = draft.maps || "";
        if (document.getElementById("adminJenisKerja") && draft.jenisKerja) document.getElementById("adminJenisKerja").value = draft.jenisKerja;
        if (document.getElementById("adminPrefKerja") && draft.prefKerja) document.getElementById("adminPrefKerja").value = draft.prefKerja;
        if (document.getElementById("adminDeadline")) document.getElementById("adminDeadline").value = draft.deadline || "";

        const selectPend = document.getElementById("adminPendidikanSelect");
        if (selectPend && draft.pendidikanSelect) {
            selectPend.value = draft.pendidikanSelect;
            cekPendidikanManual(draft.pendidikanSelect);
        }
        if (document.getElementById("adminPendidikanManual")) {
            document.getElementById("adminPendidikanManual").value = draft.pendidikanManual || "";
        }

        const selectKat = document.getElementById("adminKategoriSelect");
        if (selectKat && draft.kategoriSelect) {
            selectKat.value = draft.kategoriSelect;
            cekKategoriManual(draft.kategoriSelect);
        }
        if (document.getElementById("adminKategoriManual")) {
            document.getElementById("adminKategoriManual").value = draft.kategoriManual || "";
        }

        if (document.getElementById("adminSyarat")) document.getElementById("adminSyarat").value = draft.syarat || "";
        if (document.getElementById("adminDeskripsi")) document.getElementById("adminDeskripsi").value = draft.deskripsi || "";
        if (document.getElementById("adminBenefit")) document.getElementById("adminBenefit").value = draft.benefit || "";
        if (document.getElementById("adminEmail")) document.getElementById("adminEmail").value = draft.email || "";
        if (document.getElementById("adminSubjekEmail")) document.getElementById("adminSubjekEmail").value = draft.subjekEmail || "";
        if (document.getElementById("adminWa")) document.getElementById("adminWa").value = draft.wa || "";
        if (document.getElementById("adminWebsite")) document.getElementById("adminWebsite").value = draft.website || "";
        if (document.getElementById("adminFormLoker")) document.getElementById("adminFormLoker").value = draft.formLoker || "";

        if (document.getElementById("adminCheckBuka")) document.getElementById("adminCheckBuka").checked = draft.checkBuka !== false;
        if (document.getElementById("adminCheckPin")) document.getElementById("adminCheckPin").checked = draft.checkPin === true;
        if (document.getElementById("adminCheckVerified")) document.getElementById("adminCheckVerified").checked = draft.checkVerified === true;

        const statusEl = document.getElementById("adminDraftStatusText");
        if (statusEl) statusEl.innerText = "Draft dipulihkan";
        return true;
    } catch (_) {
        return false;
    }
}

// =========================================
// PENCARIAN PT INSTAN
// =========================================
function perbaruiHasilCariPtTambah() {
    const hasilBox = document.getElementById("adminCariPtHasilBox");
    if (!hasilBox) return;

    const kw = (kataKunciCariPtTambah || "").trim().toLowerCase();
    const daftarPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT : [];

    if (!kw) {
        hasilBox.classList.add("hidden");
        hasilBox.innerHTML = "";
        return;
    }

    const cocok = daftarPt
        .filter(pt => {
            const nama = (pt.nama || "").toLowerCase();
            const alamat = (pt.alamat || "").toLowerCase();
            const industri = (pt.industri || "").toLowerCase();
            return nama.includes(kw) || alamat.includes(kw) || industri.includes(kw);
        })
        .slice(0, 6);

    hasilBox.classList.remove("hidden");

    if (cocok.length === 0) {
        hasilBox.innerHTML = `
            <div style="padding:8px 10px;font-size:11px;font-weight:700;color:var(--text-muted);background:var(--card-bg);border:1px solid var(--border-color);border-radius:10px;margin-top:6px;">
                PT "${escapeHTML(kataKunciCariPtTambah)}" tidak ditemukan. Isi manual di bawah.
            </div>
        `;
        return;
    }

    const rowsHTML = cocok.map(pt => {
        const namaAman = escapeHTML(pt.nama || "");
        const wilayahAman = escapeHTML(pt.alamat || pt.industri || "Bandung Raya");
        const namaJs = escapeJsArg(pt.nama || "");
        const badgeVer = pt.verified ? `<span style="color:#1d4ed8;font-weight:900;">✓</span>` : "";

        return `
            <button type="button" onclick="pilihPtDariPencarianInstan('${namaJs}')"
                style="width:100%;text-align:left;padding:8px 10px;background:var(--card-bg);border:none;border-bottom:1px solid var(--border-color);cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div style="min-width:0;flex:1;">
                    <div style="font-size:11.5px;font-weight:800;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                        ${namaAman} ${badgeVer}
                    </div>
                    <div style="font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                        ${wilayahAman}
                    </div>
                </div>
                <span style="font-size:10px;font-weight:800;color:var(--color-primary);flex-shrink:0;">Pilih</span>
            </button>
        `;
    }).join("");

    hasilBox.innerHTML = `
        <div style="margin-top:6px;border:1px solid var(--border-color);border-radius:10px;overflow:hidden;background:var(--card-bg);">
            ${rowsHTML}
        </div>
    `;
}

function pilihPtDariPencarianInstan(namaPt) {
    const selectPt = document.getElementById("adminPilihanPt");
    if (selectPt) {
        const opsiAda = Array.from(selectPt.options).some(o => o.value.toLowerCase() === String(namaPt).toLowerCase());
        if (opsiAda) selectPt.value = namaPt;
    }

    pilihPtDariDropdown(namaPt);

    kataKunciCariPtTambah = "";
    const inputCari = document.getElementById("adminCariPtTambahInput");
    if (inputCari) inputCari.value = "";
    perbaruiHasilCariPtTambah();
    notifAman(`Data PT "${namaPt}" otomatis diisi!`);
}

function bersihkanPencarianPtTambah() {
    kataKunciCariPtTambah = "";
    const inputCari = document.getElementById("adminCariPtTambahInput");
    if (inputCari) {
        inputCari.value = "";
        inputCari.focus();
    }
    perbaruiHasilCariPtTambah();
}

// =========================================
// TAMPILAN FORM TAMBAH POSTINGAN RAPI DI HP + PRESET DEADLINE
// =========================================
function pasangShortcutDeadlineForm(inputId, containerId) {
    const inputEl = document.getElementById(inputId);
    if (!inputEl || !inputEl.parentNode) return;

    let bar = document.getElementById(containerId);
    if (!bar) {
        bar = document.createElement("div");
        bar.id = containerId;
        inputEl.insertAdjacentElement("afterend", bar);
    }

    bar.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;";
    bar.innerHTML = `
        <button type="button" onclick="setDeadlineCepatForm('${inputId}', 0)" class="btn-mini-admin admin-btn-compact" style="background:#16a34a;padding:3px 7px;font-size:10px;">Tanpa Deadline</button>
        <button type="button" onclick="setDeadlineCepatForm('${inputId}', 3)" class="btn-mini-admin admin-btn-compact" style="background:#d97706;padding:3px 7px;font-size:10px;">+3 Hari</button>
        <button type="button" onclick="setDeadlineCepatForm('${inputId}', 7)" class="btn-mini-admin admin-btn-compact" style="background:#2563eb;padding:3px 7px;font-size:10px;">+7 Hari</button>
        <button type="button" onclick="setDeadlineCepatForm('${inputId}', 14)" class="btn-mini-admin admin-btn-compact" style="background:#4f46e5;padding:3px 7px;font-size:10px;">+14 Hari</button>
    `;
}

function selaraskanTampilanFormTambahSepertiEdit(formContainer) {
    if (!formContainer) return;

    formContainer.classList.add("loker-card");
    formContainer.style.marginBottom = "10px";
    formContainer.style.display = "block";

    if (!formContainer.dataset.autosaveBound) {
        formContainer.dataset.autosaveBound = "1";
        formContainer.addEventListener("input", jadwalkanAutosaveDraft);
        formContainer.addEventListener("change", jadwalkanAutosaveDraft);
    }

    const deskInput = document.getElementById("adminDeskripsi");
    if (deskInput && !deskInput.dataset.templateAutoBound) {
        deskInput.dataset.templateAutoBound = "1";
        deskInput.addEventListener("blur", () => {
            const posisiVal = document.getElementById("adminPosisi")?.value.trim() || "";
            simpanDeskripsiKeTemplateOtomatis(deskInput.value, posisiVal);
        });
    }

    const totalPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT.length : 0;

    let headerForm = document.getElementById("adminTambahFormHeader");
    if (!headerForm) {
        headerForm = document.createElement("div");
        headerForm.id = "adminTambahFormHeader";
        formContainer.insertBefore(headerForm, formContainer.firstChild);
    }

    headerForm.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border-color);flex-wrap:wrap;";
    headerForm.innerHTML = `
        <div style="font-size:13px;font-weight:800;color:var(--color-primary);">Tambah Postingan Loker</div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <span id="adminDraftStatusText" style="font-size:10px;font-weight:800;color:#16a34a;white-space:nowrap;">Autosave aktif</span>
            <button type="button" onclick="resetFormAdmin(true)" class="btn-mini-admin admin-btn-compact" style="background:#64748b;">Bersihkan</button>
        </div>
    `;

    let cariPtBox = document.getElementById("adminTambahCariPtBox");
    if (!cariPtBox) {
        cariPtBox = document.createElement("div");
        cariPtBox.id = "adminTambahCariPtBox";
        headerForm.insertAdjacentElement("afterend", cariPtBox);
    }

    cariPtBox.style.cssText = "margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border-color);display:block;width:100%;";
    cariPtBox.innerHTML = `
        <label style="font-size:10px;font-weight:800;display:block;margin-bottom:4px;">Cari PT Cepat (${totalPt} PT terdaftar)</label>
        <div style="display:flex;gap:6px;align-items:center;width:100%;">
            <input type="text" id="adminCariPtTambahInput" class="search-input admin-compact-search"
                style="flex:1;min-width:0;"
                placeholder="Ketik nama PT / wilayah tanpa scroll..."
                value="${escapeHTML(kataKunciCariPtTambah)}">
            <button type="button" onclick="bersihkanPencarianPtTambah()" class="btn-mini-admin admin-btn-compact" style="background:#64748b;padding:8px 10px;flex-shrink:0;">Reset</button>
        </div>
        <div id="adminCariPtHasilBox" class="hidden"></div>
    `;

    const inputCariPt = document.getElementById("adminCariPtTambahInput");
    if (inputCariPt) {
        inputCariPt.oninput = (e) => {
            kataKunciCariPtTambah = e.target.value;
            perbaruiHasilCariPtTambah();
        };
        inputCariPt.onfocus = () => {
            if (kataKunciCariPtTambah.trim()) perbaruiHasilCariPtTambah();
        };
    }

    let presetBar = document.getElementById("adminTambahPresetToolbar");
    if (!presetBar) {
        presetBar = document.createElement("div");
        presetBar.id = "adminTambahPresetToolbar";
        cariPtBox.insertAdjacentElement("afterend", presetBar);
    }

    presetBar.style.cssText = "margin-bottom:12px;padding-bottom:8px;border-bottom:1px dashed var(--border-color);display:flex;flex-wrap:wrap;align-items:center;gap:6px;";
    renderBarTemplateDeskripsi();

    pasangShortcutDeadlineForm("adminDeadline", "adminDeadlineShortcutBar");

    const fieldIdsPenuh = [
        "adminPilihanPt",
        "adminPerusahaan",
        "adminPosisi",
        "adminWilayah",
        "adminMaps",
        "adminDeadline",
        "adminPendidikanSelect",
        "adminPendidikanManual",
        "adminKategoriSelect",
        "adminKategoriManual",
        "adminSyarat",
        "adminDeskripsi",
        "adminBenefit",
        "adminWebsite",
        "adminFormLoker"
    ];

    fieldIdsPenuh.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.width = "100%";
        el.style.maxWidth = "100%";
        el.style.boxSizing = "border-box";
    });
}

// =========================================
// HEADER PANEL ADMIN (AMAN: TIDAK MENYEMBUNYIKAN JIKA BELUM LOGIN ADMIN)
// =========================================
function cariKartuPanelAdmin() {
    const subtitleEl = document.getElementById("adminPanelSubtitle");
    if (subtitleEl) {
        const card = subtitleEl.closest(".brutal-card, .sub-header-desc, .card, section, div");
        if (card) return card;
    }
    const btnKeluar = document.querySelector("[onclick*='keluarAdmin']");
    if (btnKeluar) {
        const card = btnKeluar.closest(".brutal-card, .sub-header-desc, .card, section, div");
        if (card) return card;
    }
    return null;
}

function aktifkanKlikJudulPanelAdmin(panelCard) {
    if (!panelCard) return;
    const headings = panelCard.querySelectorAll("h1, h2, h3, h4");
    for (const h of headings) {
        const txt = (h.textContent || "").trim().toLowerCase();
        if (txt.includes("panel admin") && !h.dataset.boundTambahLoker) {
            h.dataset.boundTambahLoker = "1";
            h.style.cursor = "pointer";
            h.title = "Klik untuk kembali ke form Tambah Postingan Loker";
            h.addEventListener("click", () => pilihModeKelolaAdmin("tambah"));
            break;
        }
    }
}

function renderStatistikAdminHTML() {
    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const totalLoker = daftar.length;
    const totalAktif = daftar.filter(l => !cekStatusKedaluwarsaAdmin(l)).length;
    const totalTanpaDeadline = daftar.filter(l => !cekStatusKedaluwarsaAdmin(l) && !getInfoDeadlineBadge(l).hasDeadline).length;
    const totalSemuaKlik = daftar.reduce((acc, l) => acc + (Number(l.totalKlikLamar) || 0), 0);

    return `
        <div class="admin-stats-strip" style="margin-top:8px;margin-bottom:0;grid-template-columns:repeat(4,1fr);">
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color:var(--color-primary);">${totalLoker}</div>
                <div class="admin-stat-lbl">Total</div>
            </div>
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color:#16a34a;">${totalAktif}</div>
                <div class="admin-stat-lbl">Buka</div>
            </div>
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color:#0284c7;">${totalTanpaDeadline}</div>
                <div class="admin-stat-lbl">Tanpa DL</div>
            </div>
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color:#7c3aed;">${totalSemuaKlik}</div>
                <div class="admin-stat-lbl">Klik Lamar</div>
            </div>
        </div>
    `;
}

function pastikanHeaderPanelAdmin() {
    const panelCard = cariKartuPanelAdmin();
    aktifkanKlikJudulPanelAdmin(panelCard);

    const fallbackAnchor = document.getElementById("adminDaftarPtContainer") || document.getElementById("adminDaftarLokerContainer");
    if (!panelCard && !fallbackAnchor) return null;

    let headerBlock = document.getElementById("adminPanelSubNavBlock");
    if (!headerBlock) {
        headerBlock = document.createElement("div");
        headerBlock.id = "adminPanelSubNavBlock";
        headerBlock.style.cssText = "margin-top:10px;padding-top:10px;border-top:1px solid var(--border-color);";

        if (panelCard) {
            panelCard.appendChild(headerBlock);
        } else if (fallbackAnchor?.parentNode) {
            fallbackAnchor.parentNode.insertBefore(headerBlock, fallbackAnchor);
        }
    }

    const isPt = modeKelolaAdmin === "pt";
    const isLoker = modeKelolaAdmin === "loker";

    headerBlock.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;max-width:340px;">
            <button type="button" id="btnTabKelolaPt" onclick="pilihModeKelolaAdmin('pt')"
                style="padding:9px 10px;border-radius:10px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${isPt ? 'var(--color-primary)' : 'var(--border-color)'};background:${isPt ? 'var(--color-primary)' : 'var(--card-bg)'};color:${isPt ? '#ffffff' : 'var(--text-main)'};">
                Kelola PT
            </button>
            <button type="button" id="btnTabKelolaLoker" onclick="pilihModeKelolaAdmin('loker')"
                style="padding:9px 10px;border-radius:10px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${isLoker ? 'var(--color-primary)' : 'var(--border-color)'};background:${isLoker ? 'var(--color-primary)' : 'var(--card-bg)'};color:${isLoker ? '#ffffff' : 'var(--text-main)'};">
                Kelola Loker
            </button>
        </div>
        ${renderStatistikAdminHTML()}
    `;

    return headerBlock;
}

function cariWadahFormTambahLoker(panelCard, daftarLokerEl, daftarPtEl) {
    const inputPatokan = document.getElementById("adminPerusahaan") || document.getElementById("adminPosisi") || document.getElementById("adminPilihanPt");
    if (!inputPatokan) return null;

    const cardTerdekat = inputPatokan.closest("form, .brutal-card, .sub-header-desc, .card, section");
    if (cardTerdekat && cardTerdekat !== panelCard && !cardTerdekat.contains(daftarPtEl) && !cardTerdekat.contains(daftarLokerEl)) {
        return cardTerdekat;
    }

    let el = inputPatokan.parentElement;
    while (el && el !== document.body) {
        const parent = el.parentElement;
        if (parent && parent === panelCard?.parentElement) {
            if (el !== panelCard && el !== daftarLokerEl && el !== daftarPtEl && !el.contains(daftarLokerEl) && !el.contains(daftarPtEl)) {
                return el;
            }
        }
        el = parent;
    }
    return null;
}

function cariWadahHeaderKelolaPt(panelCard, ptContainer, ptToolbar, ptEditorBox) {
    const candidates = document.querySelectorAll(".brutal-card, .sub-header-desc, .card, section");
    for (const node of candidates) {
        if (node === panelCard || node === ptContainer || node === ptToolbar || node === ptEditorBox) continue;
        if (node.contains(panelCard) || node.contains(ptContainer) || node.contains(ptToolbar)) continue;
        const txt = (node.textContent || "").trim().toLowerCase();
        if (txt.includes("kelola profil perusahaan (pt)") || txt.includes("kelola profil pt")) {
            return node;
        }
    }
    return null;
}

function cariElemenBersihkanKedaluwarsa(containerLoker) {
    const byId = document.getElementById("btnBersihkanKedaluwarsa") || document.getElementById("adminBtnBersihkanKedaluwarsa");
    if (byId) return byId;

    const candidates = document.querySelectorAll("button, a");
    for (const node of candidates) {
        if (node === containerLoker || node.contains(containerLoker)) continue;
        const txt = (node.textContent || "").trim().toLowerCase();
        if (txt.includes("bersihkan loker kedaluwarsa") || txt.includes("bersihkan kedaluwarsa")) {
            return node;
        }
    }
    return null;
}

function terapkanVisibilitasBagianAdmin() {
    const panelCard = cariKartuPanelAdmin();
    if (!panelCard && !document.getElementById("adminPerusahaan") && !document.getElementById("adminDaftarLokerContainer")) {
        return;
    }

    pastikanHeaderPanelAdmin();

    const lokerContainer = document.getElementById("adminDaftarLokerContainer");
    const lokerSearchBar = document.getElementById("adminLokerSearchWrap");
    const lokerEditorBox = document.getElementById("adminLokerInlineEditor");
    const ptContainer = document.getElementById("adminDaftarPtContainer");
    const ptToolbar = document.getElementById("adminPtToolbar");
    const ptEditorBox = document.getElementById("adminPtInlineEditor");
    const ptHeaderCard = cariWadahHeaderKelolaPt(panelCard, ptContainer, ptToolbar, ptEditorBox);
    const formTambahLoker = cariWadahFormTambahLoker(panelCard, lokerContainer, ptContainer);
    const bersihkanEl = cariElemenBersihkanKedaluwarsa(lokerContainer);

    if (formTambahLoker) {
        selaraskanTampilanFormTambahSepertiEdit(formTambahLoker);
        formTambahLoker.classList.add("hidden");
    }
    if (lokerSearchBar) lokerSearchBar.classList.add("hidden");
    if (lokerEditorBox) lokerEditorBox.classList.add("hidden");
    if (lokerContainer) lokerContainer.classList.add("hidden");
    if (bersihkanEl) bersihkanEl.classList.add("hidden");
    if (ptHeaderCard) ptHeaderCard.classList.add("hidden");
    if (ptToolbar) ptToolbar.classList.add("hidden");
    if (ptEditorBox) ptEditorBox.classList.add("hidden");
    if (ptContainer) ptContainer.classList.add("hidden");

    if (modeKelolaAdmin === "pt") {
        lokerSedangDiedit = null;
        if (ptHeaderCard) ptHeaderCard.classList.remove("hidden");
        if (ptToolbar) ptToolbar.classList.remove("hidden");
        if (ptEditorBox && ptSedangDiedit) ptEditorBox.classList.remove("hidden");
        if (ptContainer) ptContainer.classList.remove("hidden");
    } else if (modeKelolaAdmin === "loker") {
        ptSedangDiedit = null;
        if (lokerSearchBar) lokerSearchBar.classList.remove("hidden");
        if (lokerEditorBox && lokerSedangDiedit) lokerEditorBox.classList.remove("hidden");
        if (lokerContainer) lokerContainer.classList.remove("hidden");
        if (bersihkanEl) bersihkanEl.classList.remove("hidden");
    } else {
        ptSedangDiedit = null;
        lokerSedangDiedit = null;
        if (formTambahLoker) formTambahLoker.classList.remove("hidden");
    }
}

function pilihModeKelolaAdmin(mode) {
    if (mode === "pt") {
        modeKelolaAdmin = "pt";
        renderAdminDaftarPT();
    } else if (mode === "loker") {
        modeKelolaAdmin = "loker";
        renderAdminDaftarLoker();
    } else {
        modeKelolaAdmin = "tambah";
        resetFormAdmin(false);
        pulihkanDraftFormTambahJikaAda();
    }
    terapkanVisibilitasBagianAdmin();
}

// =========================================
// LOGIN ADMIN MULTI-METODE
// =========================================
function bukaLoginAdmin() {
    const { auth } = pastikanFirebaseSiap();
    if (!auth) {
        notifAman("Konfigurasi Firebase belum dimuat. Muat ulang halaman.");
        return;
    }

    popupAman({
        judul: "Login Admin Loker Baraya",
        isiHTML: `
            <div style="text-align:left;display:flex;flex-direction:column;gap:10px;margin-top:4px;">
                <button type="button" id="btnLoginGoogleAdmin" class="btn-simpan-profil" style="background:#1d4ed8;margin-top:0;display:flex;align-items:center;justify-content:center;gap:8px;">
                    Masuk Cepat dengan Google
                </button>
                <div style="text-align:center;font-size:11px;font-weight:800;color:var(--text-muted);margin:2px 0;">— ATAU PAKAI EMAIL & PASSWORD —</div>
                <div>
                    <label style="font-size:11px;font-weight:800;display:block;margin-bottom:4px;">Email Admin</label>
                    <input type="email" id="loginAdminEmail" class="search-input" style="padding-left:12px;" placeholder="admin@lokerbaraya.com">
                </div>
                <div>
                    <label style="font-size:11px;font-weight:800;display:block;margin-bottom:4px;">Password</label>
                    <input type="password" id="loginAdminPass" class="search-input" style="padding-left:12px;" placeholder="Masukkan password admin">
                </div>
                <div id="loginAdminError" style="font-size:11px;color:#ef4444;font-weight:700;display:none;word-break:break-word;"></div>
            </div>
        `,
        tombolBatal: "Batal",
        tombolOk: "Masuk Email",
        kelasTombolOk: "btn-popup-confirm",
        onConfirm: async () => {
            const email = document.getElementById("loginAdminEmail").value.trim();
            const pass = document.getElementById("loginAdminPass").value;
            const errBox = document.getElementById("loginAdminError");

            if (!email || !pass) {
                errBox.innerText = "Isi email & password, atau tekan tombol Masuk Cepat dengan Google di atas.";
                errBox.style.display = "block";
                return false;
            }

            try {
                const activeAuth = pastikanFirebaseSiap().auth;
                await signInWithEmailAndPassword(activeAuth, email, pass);
                notifAman("Login Admin berhasil!");
                if (typeof gantiTabNavigasi === "function") gantiTabNavigasi("admin");
                return true;
            } catch (error) {
                let pesanErr = error.message;
                if (error.code === "auth/invalid-credential" || error.code === "auth/wrong-password" || error.code === "auth/user-not-found") {
                    pesanErr = "Email atau password admin salah.";
                } else if (error.code === "auth/unauthorized-domain") {
                    pesanErr = "Domain belum diizinkan di Firebase Console > Authentication > Settings > Authorized domains.";
                }
                errBox.innerText = "Gagal login: " + pesanErr;
                errBox.style.display = "block";
                return false;
            }
        }
    });

    setTimeout(() => {
        const btnGoogle = document.getElementById("btnLoginGoogleAdmin");
        if (btnGoogle) {
            btnGoogle.onclick = async () => {
                const errBox = document.getElementById("loginAdminError");
                const activeAuth = pastikanFirebaseSiap().auth;
                try {
                    const result = await signInWithPopup(activeAuth, googleProvider);
                    tutupPopupAman();
                    notifAman(`Login Google berhasil (${escapeHTML(result.user?.email || "")})!`);
                    if (typeof gantiTabNavigasi === "function") gantiTabNavigasi("admin");
                } catch (error) {
                    if (error.code === "auth/popup-blocked" || error.code === "auth/cancelled-popup-request" || error.code === "auth/operation-not-supported-in-this-environment") {
                        try {
                            await signInWithRedirect(activeAuth, googleProvider);
                        } catch (redirErr) {
                            if (errBox) {
                                errBox.innerText = "Gagal login Google: " + redirErr.message;
                                errBox.style.display = "block";
                            }
                        }
                    } else if (error.code === "auth/unauthorized-domain") {
                        if (errBox) {
                            errBox.innerText = "Domain ini (" + window.location.hostname + ") belum terdaftar di Authorized Domains Firebase Authentication.";
                            errBox.style.display = "block";
                        }
                    } else {
                        if (errBox) {
                            errBox.innerText = "Gagal login Google: " + error.message;
                            errBox.style.display = "block";
                        }
                    }
                }
            };
        }
    }, 50);
}

async function keluarAdmin() {
    try {
        const activeAuth = pastikanFirebaseSiap().auth;
        if (activeAuth) await signOut(activeAuth);
        localStorage.removeItem('loker_admin_session');
        notifAman("Berhasil keluar dari mode Admin.");
        if (typeof gantiTabNavigasi === "function") gantiTabNavigasi("home");
    } catch (error) {
        notifAman("Gagal keluar: " + error.message);
    }
}

async function muatDropdownPtAdmin() {
    const select = document.getElementById("adminPilihanPt");
    if (select && Array.isArray(window.dataProfilPT)) {
        select.innerHTML = '<option value="">-- Buat Perusahaan Baru / Manual --</option>';
        window.dataProfilPT.forEach(pt => {
            const opt = document.createElement("option");
            opt.value = pt.nama;
            opt.innerText = pt.nama;
            select.appendChild(opt);
        });
    }

    pulihkanDraftFormTambahJikaAda();
    terapkanVisibilitasBagianAdmin();
    perbaruiHasilCariPtTambah();
}

function pilihPtDariDropdown(namaPt) {
    if (!namaPt) {
        jadwalkanAutosaveDraft();
        return;
    }
    const daftarPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT : [];
    const pt = daftarPt.find(p => (p.nama || "").toLowerCase() === String(namaPt).toLowerCase());
    if (pt) {
        if (document.getElementById("adminPerusahaan")) document.getElementById("adminPerusahaan").value = pt.nama;
        if (document.getElementById("adminLogoText")) document.getElementById("adminLogoText").value = pt.logo || pt.nama.substring(0, 2).toUpperCase();
        if (document.getElementById("adminLogoData")) document.getElementById("adminLogoData").value = pt.logoImg || "";
        if (document.getElementById("adminWilayah")) document.getElementById("adminWilayah").value = pt.alamat || "";
        if (document.getElementById("adminMaps")) document.getElementById("adminMaps").value = pt.maps || "";
        if (document.getElementById("adminEmail")) document.getElementById("adminEmail").value = pt.email || "";
        if (document.getElementById("adminWa")) document.getElementById("adminWa").value = pt.wa || "";
        if (document.getElementById("adminWebsite")) document.getElementById("adminWebsite").value = pt.website || "";
        if (document.getElementById("adminCheckVerified")) document.getElementById("adminCheckVerified").checked = pt.verified === true;
        simpanDraftFormTambahKeStorage();
    }
}

function prosesUploadLogoPt(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        event.target.value = "";
        notifAman("File harus berupa gambar (JPG, PNG, atau WEBP).");
        return;
    }

    if (file.size > MAKS_UKURAN_LOGO_BYTES) {
        event.target.value = "";
        notifAman("Ukuran logo maksimal 400 KB agar database tetap ringan.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        const logoInput = document.getElementById("adminLogoData");
        if (logoInput && typeof e.target?.result === "string") {
            logoInput.value = e.target.result;
            simpanDraftFormTambahKeStorage();
            notifAman("Logo PT berhasil diunggah!");
        }
    };
    reader.readAsDataURL(file);
}

function cekPendidikanManual(val) {
    const inputManual = document.getElementById("adminPendidikanManual");
    if (!inputManual) return;
    if (val === "Lainnya") {
        inputManual.classList.remove("hidden");
    } else {
        inputManual.classList.add("hidden");
        inputManual.value = "";
    }
    jadwalkanAutosaveDraft();
}

function cekKategoriManual(val) {
    const inputManual = document.getElementById("adminKategoriManual");
    if (!inputManual) return;
    if (val === "Lainnya") {
        inputManual.classList.remove("hidden");
    } else {
        inputManual.classList.add("hidden");
        inputManual.value = "";
    }
    jadwalkanAutosaveDraft();
}

async function simpanLowonganAdmin() {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const editId = document.getElementById("adminEditId")?.value.trim() || "";
    const perusahaan = document.getElementById("adminPerusahaan")?.value.trim() || "";
    const logoText = document.getElementById("adminLogoText")?.value.trim() || perusahaan.substring(0, 2).toUpperCase();
    const logoImg = document.getElementById("adminLogoData")?.value.trim() || "";
    const posisi = document.getElementById("adminPosisi")?.value.trim() || "";
    const wilayah = document.getElementById("adminWilayah")?.value.trim() || "";
    const maps = document.getElementById("adminMaps")?.value.trim() || "";
    const jenisKerja = document.getElementById("adminJenisKerja")?.value || "Full Time";
    const pref = document.getElementById("adminPrefKerja")?.value || "WFO";
    const deadlineRaw = document.getElementById("adminDeadline")?.value || "";
    const deadlineBersih = normalisasiTanggalDeadline(deadlineRaw);

    let pendidikan = document.getElementById("adminPendidikanSelect")?.value || "SMA/SMK Sederajat";
    if (pendidikan === "Lainnya") pendidikan = document.getElementById("adminPendidikanManual")?.value.trim() || "Lainnya";

    let kategori = document.getElementById("adminKategoriSelect")?.value || "Umum";
    if (kategori === "Lainnya") kategori = document.getElementById("adminKategoriManual")?.value.trim() || "Umum";

    const syaratRaw = document.getElementById("adminSyarat")?.value.trim() || "";
    const deskripsi = document.getElementById("adminDeskripsi")?.value.trim() || "";
    const benefit = document.getElementById("adminBenefit")?.value.trim() || "";
    const email = document.getElementById("adminEmail")?.value.trim() || "";
    const subjekEmail = document.getElementById("adminSubjekEmail")?.value.trim() || "";
    const wa = document.getElementById("adminWa")?.value.trim() || "";
    const website = document.getElementById("adminWebsite")?.value.trim() || "";
    const formLoker = document.getElementById("adminFormLoker")?.value.trim() || "";

    const buka = document.getElementById("adminCheckBuka")?.checked ?? true;
    const isPin = document.getElementById("adminCheckPin")?.checked ?? false;
    const verified = document.getElementById("adminCheckVerified")?.checked ?? false;

    if (!perusahaan || !posisi || !wilayah) {
        popupAman({
            judul: "Data Belum Lengkap",
            tipe: "danger",
            isiHTML: "Nama Perusahaan, Posisi Pekerjaan, dan Lokasi wajib diisi sebelum mempublikasikan lowongan.",
            tombolBatal: "",
            tombolOk: "Mengerti",
            kelasTombolOk: "btn-popup-confirm"
        });
        return;
    }

    simpanDeskripsiKeTemplateOtomatis(deskripsi, posisi);

    try {
        const daftarPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT : [];
        const daftarLoker = Array.isArray(window.dataLoker) ? window.dataLoker : [];

        const ptExist = daftarPt.find(p => (p.nama || "").toLowerCase() === perusahaan.toLowerCase());
        const ptData = {
            nama: perusahaan,
            logo: logoText,
            logoImg: logoImg || (ptExist ? ptExist.logoImg : ""),
            industri: ptExist?.industri || kategori,
            jumlahPegawai: ptExist?.jumlahPegawai || "10 - 50 pegawai",
            profilPt: ptExist?.profilPt || `${perusahaan} adalah perusahaan mitra resmi.`,
            email: email || (ptExist?.email || ""),
            alamat: wilayah || (ptExist?.alamat || ""),
            maps: maps || (ptExist?.maps || ""),
            website: website || (ptExist?.website || ""),
            wa: wa || (ptExist?.wa || ""),
            verified
        };

        if (ptExist && ptExist.id) {
            await updateDoc(doc(db, "profilPT", String(ptExist.id)), ptData);
        } else {
            await addDoc(collection(db, "profilPT"), ptData);
        }

        const syaratArray = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean) : ["Disiplin", "Bertanggung jawab"];
        const existingItem = editId ? daftarLoker.find(l => String(l.id) === editId) : null;

        const lokerData = {
            posisi,
            perusahaan,
            wilayah,
            maps,
            jenisKerja,
            pref,
            pendidikan,
            kategori,
            pengalaman: "1 - 3 Tahun",
            waktu: "hari ini",
            isNew: true,
            isPin,
            verified,
            buka,
            deadline: deadlineBersih,
            syarat: syaratArray,
            deskripsi,
            benefit,
            email,
            subjekEmail,
            wa,
            website,
            formLoker,
            totalKlikLamar: existingItem?.totalKlikLamar || 0,
            klikWa: existingItem?.klikWa || 0,
            klikEmail: existingItem?.klikEmail || 0,
            klikWeb: existingItem?.klikWeb || 0,
            klikForm: existingItem?.klikForm || 0,
            createdAt: existingItem?.createdAt || Date.now()
        };

        let savedId = editId;
        if (editId) {
            await updateDoc(doc(db, "loker", editId), lokerData);
        } else {
            const docRef = await addDoc(collection(db, "loker"), lokerData);
            savedId = docRef.id;
        }

        resetFormAdmin(true);
        salinFormatShareAdmin('wa', { ...lokerData, id: savedId }, true);
    } catch (error) {
        console.error("Firestore Error:", error);
        notifAman("Gagal menyimpan ke Firestore: " + error.message);
    }
}

function resetFormAdmin(hapusDraft = true) {
    if (document.getElementById("adminEditId")) document.getElementById("adminEditId").value = "";
    if (document.getElementById("adminPilihanPt")) document.getElementById("adminPilihanPt").selectedIndex = 0;
    if (document.getElementById("adminPerusahaan")) document.getElementById("adminPerusahaan").value = "";
    if (document.getElementById("adminLogoText")) document.getElementById("adminLogoText").value = "";
    if (document.getElementById("adminLogoFile")) document.getElementById("adminLogoFile").value = "";
    if (document.getElementById("adminLogoData")) document.getElementById("adminLogoData").value = "";
    if (document.getElementById("adminPosisi")) document.getElementById("adminPosisi").value = "";
    if (document.getElementById("adminWilayah")) document.getElementById("adminWilayah").value = "";
    if (document.getElementById("adminMaps")) document.getElementById("adminMaps").value = "";
    if (document.getElementById("adminDeadline")) document.getElementById("adminDeadline").value = "";
    if (document.getElementById("adminPendidikanSelect")) document.getElementById("adminPendidikanSelect").value = "SMA/SMK Sederajat";
    if (document.getElementById("adminPendidikanManual")) {
        document.getElementById("adminPendidikanManual").value = "";
        document.getElementById("adminPendidikanManual").classList.add("hidden");
    }
    if (document.getElementById("adminKategoriSelect")) document.getElementById("adminKategoriSelect").selectedIndex = 0;
    if (document.getElementById("adminKategoriManual")) {
        document.getElementById("adminKategoriManual").value = "";
        document.getElementById("adminKategoriManual").classList.add("hidden");
    }
    if (document.getElementById("adminSyarat")) document.getElementById("adminSyarat").value = "";
    if (document.getElementById("adminDeskripsi")) document.getElementById("adminDeskripsi").value = "";
    if (document.getElementById("adminBenefit")) document.getElementById("adminBenefit").value = "";
    if (document.getElementById("adminEmail")) document.getElementById("adminEmail").value = "";
    if (document.getElementById("adminSubjekEmail")) document.getElementById("adminSubjekEmail").value = "";
    if (document.getElementById("adminWa")) document.getElementById("adminWa").value = "";
    if (document.getElementById("adminWebsite")) document.getElementById("adminWebsite").value = "";
    if (document.getElementById("adminFormLoker")) document.getElementById("adminFormLoker").value = "";

    if (document.getElementById("adminCheckBuka")) document.getElementById("adminCheckBuka").checked = true;
    if (document.getElementById("adminCheckPin")) document.getElementById("adminCheckPin").checked = false;
    if (document.getElementById("adminCheckVerified")) document.getElementById("adminCheckVerified").checked = false;

    kataKunciCariPtTambah = "";
    if (document.getElementById("adminCariPtTambahInput")) document.getElementById("adminCariPtTambahInput").value = "";
    perbaruiHasilCariPtTambah();

    if (document.getElementById("adminBtnSubmit")) document.getElementById("adminBtnSubmit").innerText = '+ Publikasikan';
    document.getElementById("adminBtnCancel")?.classList.add("hidden");
    if (document.getElementById("adminPanelSubtitle")) document.getElementById("adminPanelSubtitle").innerText = "Tambah lowongan pekerjaan baru secara instan.";

    if (hapusDraft) hapusDraftFormTambahDariStorage();
}

function isiFormDariItem(item, isDuplikat = false) {
    modeKelolaAdmin = "tambah";
    terapkanVisibilitasBagianAdmin();

    document.getElementById("adminEditId").value = isDuplikat ? "" : String(item.id);
    if (document.getElementById("adminPilihanPt")) document.getElementById("adminPilihanPt").value = item.perusahaan;
    document.getElementById("adminPerusahaan").value = item.perusahaan || "";

    const pt = typeof window.ambilProfilPT === "function" ? window.ambilProfilPT(item.perusahaan) : {};
    if (document.getElementById("adminLogoText")) document.getElementById("adminLogoText").value = pt.logo || "";
    if (document.getElementById("adminLogoData")) document.getElementById("adminLogoData").value = pt.logoImg || "";

    document.getElementById("adminPosisi").value = isDuplikat ? `${item.posisi} (Baru)` : (item.posisi || "");
    document.getElementById("adminWilayah").value = item.wilayah || "";
    if (document.getElementById("adminMaps")) document.getElementById("adminMaps").value = item.maps || "";
    document.getElementById("adminJenisKerja").value = item.jenisKerja || "Full Time";
    if (document.getElementById("adminPrefKerja")) document.getElementById("adminPrefKerja").value = item.pref || "WFO";
    document.getElementById("adminDeadline").value = normalisasiTanggalDeadline(item.deadline);

    const selectPend = document.getElementById("adminPendidikanSelect");
    if (selectPend) {
        const optValues = Array.from(selectPend.options).map(o => o.value);
        if (optValues.includes(item.pendidikan)) {
            selectPend.value = item.pendidikan;
            document.getElementById("adminPendidikanManual")?.classList.add("hidden");
        } else {
            selectPend.value = "Lainnya";
            const manual = document.getElementById("adminPendidikanManual");
            if (manual) {
                manual.value = item.pendidikan;
                manual.classList.remove("hidden");
            }
        }
    }

    const selectKat = document.getElementById("adminKategoriSelect");
    if (selectKat) {
        const katValues = Array.from(selectKat.options).map(o => o.value);
        if (katValues.includes(item.kategori)) {
            selectKat.value = item.kategori;
            document.getElementById("adminKategoriManual")?.classList.add("hidden");
        } else {
            selectKat.value = "Lainnya";
            const manualKat = document.getElementById("adminKategoriManual");
            if (manualKat) {
                manualKat.value = item.kategori;
                manualKat.classList.remove("hidden");
            }
        }
    }

    document.getElementById("adminSyarat").value = Array.isArray(item.syarat) ? item.syarat.join('\n') : item.syarat || "";
    document.getElementById("adminDeskripsi").value = item.deskripsi || "";
    document.getElementById("adminBenefit").value = item.benefit || "";
    document.getElementById("adminEmail").value = item.email || "";
    document.getElementById("adminSubjekEmail").value = item.subjekEmail || "";
    document.getElementById("adminWa").value = item.wa || "";
    document.getElementById("adminWebsite").value = item.website || "";
    if (document.getElementById("adminFormLoker")) document.getElementById("adminFormLoker").value = item.formLoker || "";

    document.getElementById("adminCheckBuka").checked = isDuplikat ? true : (item.buka !== false);
    document.getElementById("adminCheckPin").checked = item.isPin === true;
    document.getElementById("adminCheckVerified").checked = item.verified === true;

    if (isDuplikat) {
        document.getElementById("adminBtnSubmit").innerText = '+ Publikasikan Duplikat';
        document.getElementById("adminBtnCancel")?.classList.remove("hidden");
        if (document.getElementById("adminPanelSubtitle")) document.getElementById("adminPanelSubtitle").innerText = `Duplikat Postingan dari: ${item.perusahaan}`;
        simpanDraftFormTambahKeStorage();
        notifAman("Data disalin ke form! Silakan sesuaikan lalu Publikasikan.");
    } else {
        document.getElementById("adminBtnSubmit").innerText = 'Simpan Perubahan';
        document.getElementById("adminBtnCancel")?.classList.remove("hidden");
        if (document.getElementById("adminPanelSubtitle")) document.getElementById("adminPanelSubtitle").innerText = `Edit Postingan: ${item.posisi}`;
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// =========================================
// EDITOR POSTINGAN LOKER INLINE (BUKAN POPUP)
// =========================================
function tutupEditorLokerInline() {
    lokerSedangDiedit = null;
    const editorEl = document.getElementById("adminLokerInlineEditor");
    if (editorEl) editorEl.classList.add("hidden");
}

function ambilPayloadEditorLokerInline() {
    const base = lokerSedangDiedit || {};
    const posisi = document.getElementById("editLokerPosisi")?.value.trim() || base.posisi || "Posisi Terbuka";
    const perusahaan = document.getElementById("editLokerPerusahaan")?.value.trim() || base.perusahaan || "Perusahaan Mitra";
    const wilayah = document.getElementById("editLokerWilayah")?.value.trim() || base.wilayah || "Bandung Raya";
    const jenisKerja = document.getElementById("editLokerJenisKerja")?.value || base.jenisKerja || "Full Time";
    const pref = document.getElementById("editLokerPref")?.value || base.pref || "WFO";
    const deadlineInput = document.getElementById("editLokerDeadline")?.value ?? (base.deadline || "");
    const deadline = normalisasiTanggalDeadline(deadlineInput);
    const pendidikan = document.getElementById("editLokerPendidikan")?.value.trim() || base.pendidikan || "SMA/SMK Sederajat";
    const kategori = document.getElementById("editLokerKategori")?.value.trim() || base.kategori || "Umum";
    const syaratRaw = document.getElementById("editLokerSyarat")?.value.trim() || "";
    const syaratArray = syaratRaw
        ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean)
        : (Array.isArray(base.syarat) && base.syarat.length > 0 ? base.syarat : ["Disiplin & Bertanggung jawab"]);

    const pt = typeof window.ambilProfilPT === "function" ? window.ambilProfilPT(perusahaan) : {};

    return {
        ...base,
        id: base.id || "",
        posisi,
        perusahaan,
        wilayah,
        jenisKerja,
        pref,
        deadline,
        pendidikan,
        kategori,
        syarat: syaratArray,
        deskripsi: document.getElementById("editLokerDeskripsi")?.value.trim() ?? (base.deskripsi || ""),
        benefit: document.getElementById("editLokerBenefit")?.value.trim() ?? (base.benefit || ""),
        email: document.getElementById("editLokerEmail")?.value.trim() ?? (base.email || ""),
        wa: document.getElementById("editLokerWa")?.value.trim() ?? (base.wa || ""),
        subjekEmail: document.getElementById("editLokerSubjekEmail")?.value.trim() ?? (base.subjekEmail || ""),
        website: document.getElementById("editLokerWebsite")?.value.trim() ?? (base.website || ""),
        formLoker: document.getElementById("editLokerFormLoker")?.value.trim() ?? (base.formLoker || ""),
        buka: document.getElementById("editLokerBuka") ? Boolean(document.getElementById("editLokerBuka").checked) : (base.buka !== false),
        isPin: document.getElementById("editLokerPin") ? Boolean(document.getElementById("editLokerPin").checked) : Boolean(base.isPin),
        verified: document.getElementById("editLokerVerified") ? Boolean(document.getElementById("editLokerVerified").checked) : Boolean(base.verified),
        logoText: pt.logo || perusahaan.substring(0, 2).toUpperCase(),
        logoImg: pt.logoImg || ""
    };
}

function salinFormatShareEditorInline(platform) {
    if (!lokerSedangDiedit) return;
    salinFormatShareAdmin(platform, ambilPayloadEditorLokerInline(), false);
}

function unduhPosterEditorInline(rasio = "1:1") {
    if (!lokerSedangDiedit) return;
    const payload = ambilPayloadEditorLokerInline();
    if (rasio === "9:16") buatDanUnduhPoster9x16(payload);
    else if (rasio === "3:4" || rasio === "4:3") buatDanUnduhPoster3x4(payload);
    else buatDanUnduhPosterCanvas(payload);
}

function renderEditorLokerInline(container) {
    let editorEl = document.getElementById("adminLokerInlineEditor");
    if (!lokerSedangDiedit) {
        if (editorEl) editorEl.classList.add("hidden");
        return;
    }

    if (!editorEl) {
        editorEl = document.createElement("div");
        editorEl.id = "adminLokerInlineEditor";
        editorEl.className = "loker-card";
        editorEl.style.marginBottom = "10px";
        container.parentNode.insertBefore(editorEl, container);
    }

    const item = lokerSedangDiedit;
    const syaratText = Array.isArray(item.syarat) ? item.syarat.join('\n') : (item.syarat || "");
    const jenisKerjaVal = item.jenisKerja || "Full Time";
    const prefVal = item.pref || "WFO";
    const dlIso = normalisasiTanggalDeadline(item.deadline);

    editorEl.classList.remove("hidden");
    editorEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border-color);">
            <div style="font-size:13px;font-weight:800;color:var(--color-primary);">Edit Postingan: ${escapeHTML(item.posisi || "")}</div>
            <button type="button" onclick="tutupEditorLokerInline()" class="btn-mini-admin admin-btn-compact" style="background:#64748b;">Tutup</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Posisi Pekerjaan</label>
                <input type="text" id="editLokerPosisi" class="search-input admin-compact-search" value="${escapeHTML(item.posisi || '')}">
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Nama Perusahaan</label>
                <input type="text" id="editLokerPerusahaan" class="search-input admin-compact-search" value="${escapeHTML(item.perusahaan || '')}">
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Lokasi / Wilayah</label>
                <input type="text" id="editLokerWilayah" class="search-input admin-compact-search" value="${escapeHTML(item.wilayah || '')}">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Tipe Kerja</label>
                    <select id="editLokerJenisKerja" class="search-input admin-compact-search" style="padding-left:8px;">
                        <option value="Full Time" ${jenisKerjaVal === 'Full Time' ? 'selected' : ''}>Full Time</option>
                        <option value="Part Time" ${jenisKerjaVal === 'Part Time' ? 'selected' : ''}>Part Time</option>
                        <option value="Kontrak" ${jenisKerjaVal === 'Kontrak' ? 'selected' : ''}>Kontrak</option>
                        <option value="Magang" ${jenisKerjaVal === 'Magang' ? 'selected' : ''}>Magang</option>
                        <option value="Freelance" ${jenisKerjaVal === 'Freelance' ? 'selected' : ''}>Freelance</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Sistem Kerja</label>
                    <select id="editLokerPref" class="search-input admin-compact-search" style="padding-left:8px;">
                        <option value="WFO" ${prefVal === 'WFO' ? 'selected' : ''}>WFO</option>
                        <option value="WFH" ${prefVal === 'WFH' ? 'selected' : ''}>WFH</option>
                        <option value="Hybrid" ${prefVal === 'Hybrid' ? 'selected' : ''}>Hybrid</option>
                    </select>
                </div>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Batas Lamaran (Kosongkan jika Tanpa Deadline)</label>
                <input type="date" id="editLokerDeadline" class="search-input admin-compact-search" style="padding-left:8px;" value="${escapeHTML(dlIso)}">
                <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;">
                    <button type="button" onclick="setDeadlineCepatForm('editLokerDeadline', 0)" class="btn-mini-admin admin-btn-compact" style="background:#16a34a;padding:3px 7px;font-size:10px;">Tanpa Deadline</button>
                    <button type="button" onclick="setDeadlineCepatForm('editLokerDeadline', 3)" class="btn-mini-admin admin-btn-compact" style="background:#d97706;padding:3px 7px;font-size:10px;">+3 Hari</button>
                    <button type="button" onclick="setDeadlineCepatForm('editLokerDeadline', 7)" class="btn-mini-admin admin-btn-compact" style="background:#2563eb;padding:3px 7px;font-size:10px;">+7 Hari</button>
                    <button type="button" onclick="setDeadlineCepatForm('editLokerDeadline', 14)" class="btn-mini-admin admin-btn-compact" style="background:#4f46e5;padding:3px 7px;font-size:10px;">+14 Hari</button>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Pendidikan</label>
                    <input type="text" id="editLokerPendidikan" class="search-input admin-compact-search" value="${escapeHTML(item.pendidikan || 'SMA/SMK Sederajat')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Kategori</label>
                    <input type="text" id="editLokerKategori" class="search-input admin-compact-search" value="${escapeHTML(item.kategori || 'Umum')}">
                </div>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Kualifikasi / Syarat (1 baris = 1 poin)</label>
                <textarea id="editLokerSyarat" class="search-input admin-compact-search" style="height:68px;resize:vertical;">${escapeHTML(syaratText)}</textarea>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Deskripsi Pekerjaan</label>
                <textarea id="editLokerDeskripsi" class="search-input admin-compact-search" style="height:58px;resize:vertical;">${escapeHTML(item.deskripsi || '')}</textarea>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Benefit</label>
                <input type="text" id="editLokerBenefit" class="search-input admin-compact-search" value="${escapeHTML(item.benefit || '')}">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Email HRD</label>
                    <input type="email" id="editLokerEmail" class="search-input admin-compact-search" value="${escapeHTML(item.email || '')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">WhatsApp HRD</label>
                    <input type="text" id="editLokerWa" class="search-input admin-compact-search" value="${escapeHTML(item.wa || '')}">
                </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Subjek Email</label>
                    <input type="text" id="editLokerSubjekEmail" class="search-input admin-compact-search" value="${escapeHTML(item.subjekEmail || '')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Website Resmi</label>
                    <input type="text" id="editLokerWebsite" class="search-input admin-compact-search" value="${escapeHTML(item.website || '')}">
                </div>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Link Form Loker (Google Form / Form Khusus)</label>
                <input type="url" id="editLokerFormLoker" class="search-input admin-compact-search" value="${escapeHTML(item.formLoker || '')}">
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:12px;padding-top:2px;">
                <label style="font-size:11px;font-weight:800;display:flex;align-items:center;gap:5px;cursor:pointer;">
                    <input type="checkbox" id="editLokerBuka" ${item.buka !== false ? 'checked' : ''} style="width:14px;height:14px;"> Lowongan Buka
                </label>
                <label style="font-size:11px;font-weight:800;display:flex;align-items:center;gap:5px;cursor:pointer;">
                    <input type="checkbox" id="editLokerPin" ${item.isPin ? 'checked' : ''} style="width:14px;height:14px;"> Pin Atas
                </label>
                <label style="font-size:11px;font-weight:800;display:flex;align-items:center;gap:5px;cursor:pointer;">
                    <input type="checkbox" id="editLokerVerified" ${item.verified ? 'checked' : ''} style="width:14px;height:14px;"> Verified
                </label>
            </div>
            <div style="padding-top:6px;border-top:1px dashed var(--border-color);">
                <div style="font-size:10px;font-weight:800;color:var(--text-muted);margin-bottom:6px;text-transform:uppercase;">Share &amp; Poster Cepat (Dari Isian Editor):</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    <button type="button" onclick="salinFormatShareEditorInline('wa')" class="btn-mini-admin admin-btn-compact" style="background:#22c55e;">Salin WA</button>
                    <button type="button" onclick="salinFormatShareEditorInline('tiktok')" class="btn-mini-admin admin-btn-compact" style="background:#0f172a;">TikTok</button>
                    <button type="button" onclick="unduhPosterEditorInline('1:1')" class="btn-mini-admin admin-btn-compact" style="background:#10b981;">1:1</button>
                    <button type="button" onclick="unduhPosterEditorInline('3:4')" class="btn-mini-admin admin-btn-compact" style="background:#0284c7;">3:4</button>
                    <button type="button" onclick="unduhPosterEditorInline('9:16')" class="btn-mini-admin admin-btn-compact" style="background:#7c3aed;">9:16</button>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
                <button type="button" onclick="tutupEditorLokerInline()" class="btn-reset-filter">Batal</button>
                <button type="button" onclick="simpanEditLokerInline()" class="btn-apply-filter">Simpan Perubahan Loker</button>
            </div>
        </div>
    `;
}

function editLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;

    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const item = daftar.find(l => String(l.id) === String(id));
    if (!item) return;

    modeKelolaAdmin = "loker";
    lokerSedangDiedit = { ...item };
    renderAdminDaftarLoker();
    terapkanVisibilitasBagianAdmin();

    const editorEl = document.getElementById("adminLokerInlineEditor");
    if (editorEl) editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function simpanEditLokerInline() {
    const sesi = cekSesiAdminAktif();
    if (!sesi || !lokerSedangDiedit) return;
    const { db } = sesi;
    const item = lokerSedangDiedit;

    const posisi = document.getElementById("editLokerPosisi")?.value.trim() || item.posisi;
    const perusahaan = document.getElementById("editLokerPerusahaan")?.value.trim() || item.perusahaan;
    const wilayah = document.getElementById("editLokerWilayah")?.value.trim() || item.wilayah;

    if (!posisi || !perusahaan || !wilayah) {
        notifAman("Posisi, Perusahaan, dan Wilayah tidak boleh kosong.");
        return;
    }

    const syaratRaw = document.getElementById("editLokerSyarat")?.value.trim() || "";
    const syaratArray = syaratRaw
        ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean)
        : (Array.isArray(item.syarat) && item.syarat.length > 0 ? item.syarat : ["Disiplin", "Bertanggung jawab"]);

    const deskripsiBaru = document.getElementById("editLokerDeskripsi")?.value.trim() || "";
    simpanDeskripsiKeTemplateOtomatis(deskripsiBaru, posisi);

    const deadlineInput = document.getElementById("editLokerDeadline")?.value ?? "";
    const deadlineBersih = normalisasiTanggalDeadline(deadlineInput);

    const updatedData = {
        posisi,
        perusahaan,
        wilayah,
        jenisKerja: document.getElementById("editLokerJenisKerja")?.value || "Full Time",
        pref: document.getElementById("editLokerPref")?.value || "WFO",
        deadline: deadlineBersih,
        pendidikan: document.getElementById("editLokerPendidikan")?.value.trim() || "SMA/SMK Sederajat",
        kategori: document.getElementById("editLokerKategori")?.value.trim() || "Umum",
        syarat: syaratArray,
        deskripsi: deskripsiBaru,
        benefit: document.getElementById("editLokerBenefit")?.value.trim() || "",
        email: document.getElementById("editLokerEmail")?.value.trim() || "",
        wa: document.getElementById("editLokerWa")?.value.trim() || "",
        subjekEmail: document.getElementById("editLokerSubjekEmail")?.value.trim() || "",
        website: document.getElementById("editLokerWebsite")?.value.trim() || "",
        formLoker: document.getElementById("editLokerFormLoker")?.value.trim() || "",
        buka: Boolean(document.getElementById("editLokerBuka")?.checked),
        isPin: Boolean(document.getElementById("editLokerPin")?.checked),
        verified: Boolean(document.getElementById("editLokerVerified")?.checked),
        waktu: "Diperbarui hari ini"
    };

    try {
        if (item.id) {
            await updateDoc(doc(db, "loker", String(item.id)), updatedData);
        } else {
            await addDoc(collection(db, "loker"), {
                ...updatedData,
                pengalaman: item.pengalaman || "1 - 3 Tahun",
                isNew: true,
                totalKlikLamar: Number(item.totalKlikLamar) || 0,
                klikWa: Number(item.klikWa) || 0,
                klikEmail: Number(item.klikEmail) || 0,
                klikWeb: Number(item.klikWeb) || 0,
                klikForm: Number(item.klikForm) || 0,
                createdAt: item.createdAt || Date.now()
            });
        }
        lokerSedangDiedit = null;
        tutupEditorLokerInline();
        renderAdminDaftarLoker();
        notifAman("Postingan lowongan berhasil diperbarui!");
    } catch (err) {
        notifAman("Gagal menyimpan perubahan loker: " + err.message);
    }
}

function duplikatLowongan(id) {
    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const item = daftar.find(l => String(l.id) === String(id));
    if (item) isiFormDariItem(item, true);
}

async function toggleStatusBukaLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const item = daftar.find(l => String(l.id) === String(id));
    if (!item || !item.id) return;

    const sedangTutup = cekStatusKedaluwarsaAdmin(item);
    const sisaHari = hitungSelisihHariDeadline(item.deadline);

    try {
        if (sedangTutup) {
            const payloadBuka = {
                buka: true,
                waktu: "Diperbarui hari ini",
                isNew: true
            };
            if (sisaHari !== null && sisaHari < 0) {
                payloadBuka.deadline = hitungTanggalTambahHari(7);
            }

            await updateDoc(doc(db, "loker", String(item.id)), payloadBuka);
            notifAman(
                payloadBuka.deadline
                    ? `Loker dibuka kembali! Deadline diperbarui s/d ${payloadBuka.deadline}.`
                    : "Loker dibuka kembali!"
            );
        } else {
            await updateDoc(doc(db, "loker", String(item.id)), { buka: false });
            notifAman("Lowongan ditandai Ditutup.");
        }
    } catch (err) {
        notifAman("Gagal ubah status: " + err.message);
    }
}

function konfirmasiBersihkanLokerKedaluwarsa() {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const daftarKedaluwarsa = daftar.filter(item => cekStatusKedaluwarsaAdmin(item));

    if (daftarKedaluwarsa.length === 0) {
        notifAman("Tidak ada loker kedaluwarsa atau ditutup saat ini.");
        return;
    }

    const previewHTML = daftarKedaluwarsa.map(item => {
        const infoDl = getInfoDeadlineBadge(item);
        return `
            <div class="expired-preview-item">
                <div style="min-width:0;flex:1;">
                    <div class="expired-preview-title">${escapeHTML(item.posisi || "")}</div>
                    <div class="expired-preview-sub">${escapeHTML(item.perusahaan || "")} &bull; ${escapeHTML(infoDl.teksExp)}</div>
                </div>
                <span class="badge-closed" style="flex-shrink:0;">${escapeHTML(infoDl.label)}</span>
            </div>
        `;
    }).join('');

    popupAman({
        judul: "Konfirmasi Hapus Massal",
        tipe: "danger",
        isiHTML: `
            <div class="confirm-delete-box">
                <div class="confirm-delete-count">${daftarKedaluwarsa.length} Lowongan Kedaluwarsa / Tutup</div>
                <div class="confirm-delete-desc">
                    Tindakan ini akan menghapus seluruh lowongan yang sudah lewat batas lamaran atau ditutup secara permanen dari database.
                </div>
                <div class="expired-preview-list">${previewHTML}</div>
            </div>
        `,
        tombolBatal: "Batal",
        tombolOk: `Ya, Hapus (${daftarKedaluwarsa.length})`,
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            try {
                const batch = writeBatch(db);
                daftarKedaluwarsa.forEach(item => {
                    if (item.id) batch.delete(doc(db, "loker", String(item.id)));
                });
                await batch.commit();
                notifAman(`${daftarKedaluwarsa.length} loker kedaluwarsa berhasil dihapus!`);
                return true;
            } catch (err) {
                notifAman("Gagal membersihkan loker: " + err.message);
                return false;
            }
        }
    });
}

async function hapusLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const target = daftar.find(item => String(item.id) === String(id));
    const namaPosisi = escapeHTML(target ? target.posisi : "lowongan ini");

    popupAman({
        judul: "Hapus Lowongan",
        tipe: "danger",
        isiHTML: `Apakah Anda yakin ingin menghapus postingan <strong>${namaPosisi}</strong>? Tindakan ini tidak dapat dibatalkan.`,
        tombolBatal: "Batal",
        tombolOk: "Ya, Hapus",
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            if (target && target.id) {
                try {
                    await deleteDoc(doc(db, "loker", String(target.id)));
                    if (lokerSedangDiedit && String(lokerSedangDiedit.id) === String(target.id)) {
                        tutupEditorLokerInline();
                    }
                    notifAman("Lowongan berhasil dihapus.");
                    return true;
                } catch (err) {
                    notifAman("Gagal menghapus: " + err.message);
                    return false;
                }
            }
            return false;
        }
    });
}

// =========================================
// KELOLA PROFIL PERUSAHAAN (PT)
// =========================================
function renderEditorPtInline(container) {
    let editorEl = document.getElementById("adminPtInlineEditor");
    if (!ptSedangDiedit) {
        if (editorEl) editorEl.classList.add("hidden");
        return;
    }

    if (!editorEl) {
        editorEl = document.createElement("div");
        editorEl.id = "adminPtInlineEditor";
        editorEl.className = "loker-card";
        editorEl.style.marginBottom = "10px";
        container.parentNode.insertBefore(editorEl, container);
    }

    const pt = ptSedangDiedit;
    editorEl.classList.remove("hidden");
    editorEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border-color);">
            <div style="font-size:13px;font-weight:800;color:var(--color-primary);">Edit Profil PT: ${escapeHTML(pt.nama || "")}</div>
            <button type="button" onclick="tutupEditorPtInline()" class="btn-mini-admin admin-btn-compact" style="background:#64748b;">Tutup</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Nama Perusahaan</label>
                <input type="text" id="editPtNama" class="search-input admin-compact-search" value="${escapeHTML(pt.nama || '')}">
            </div>
            <div style="display:grid;grid-template-columns:84px 1fr;gap:6px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Inisial</label>
                    <input type="text" id="editPtLogoText" class="search-input admin-compact-search" style="text-align:center;" value="${escapeHTML(pt.logo || '')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Ganti Logo (Maks. 400 KB)</label>
                    <input type="file" id="editPtLogoFile" accept="image/*" class="search-input admin-compact-search" style="padding:5px;">
                </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Sektor Industri</label>
                    <input type="text" id="editPtIndustri" class="search-input admin-compact-search" value="${escapeHTML(pt.industri || 'Manufaktur')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Jumlah Pegawai</label>
                    <input type="text" id="editPtPegawai" class="search-input admin-compact-search" value="${escapeHTML(pt.jumlahPegawai || '10 - 50 pegawai')}">
                </div>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Tentang / Profil Perusahaan</label>
                <textarea id="editPtProfil" class="search-input admin-compact-search" style="height:64px;resize:vertical;">${escapeHTML(pt.profilPt || '')}</textarea>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Alamat Lengkap</label>
                <input type="text" id="editPtAlamat" class="search-input admin-compact-search" value="${escapeHTML(pt.alamat || '')}">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Email HRD</label>
                    <input type="email" id="editPtEmail" class="search-input admin-compact-search" value="${escapeHTML(pt.email || '')}">
                </div>
                <div>
                    <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">WhatsApp HRD</label>
                    <input type="text" id="editPtWa" class="search-input admin-compact-search" value="${escapeHTML(pt.wa || '')}">
                </div>
            </div>
            <div>
                <label style="font-size:10px;font-weight:800;display:block;margin-bottom:3px;">Website Resmi</label>
                <input type="text" id="editPtWebsite" class="search-input admin-compact-search" value="${escapeHTML(pt.website || '')}">
            </div>
            <label style="font-size:11px;font-weight:800;display:flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="checkbox" id="editPtVerified" ${pt.verified ? 'checked' : ''} style="width:15px;height:15px;"> Centang Biru (Verified PT)
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
                <button type="button" onclick="tutupEditorPtInline()" class="btn-reset-filter">Batal</button>
                <button type="button" onclick="simpanEditProfilPtInline()" class="btn-apply-filter">Simpan Profil PT</button>
            </div>
        </div>
    `;
}

function tutupEditorPtInline() {
    ptSedangDiedit = null;
    const editorEl = document.getElementById("adminPtInlineEditor");
    if (editorEl) editorEl.classList.add("hidden");
}

function bukaEditProfilPT(id, namaPt) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;

    const daftarPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT : [];
    const pt = daftarPt.find(p => (id && String(p.id) === String(id)) || (p.nama || "").toLowerCase() === String(namaPt || "").toLowerCase());
    if (!pt) return;

    modeKelolaAdmin = "pt";
    ptSedangDiedit = { ...pt };
    renderAdminDaftarPT();
    terapkanVisibilitasBagianAdmin();

    const editorEl = document.getElementById("adminPtInlineEditor");
    if (editorEl) editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function simpanEditProfilPtInline() {
    const sesi = cekSesiAdminAktif();
    if (!sesi || !ptSedangDiedit) return;
    const { db } = sesi;
    const pt = ptSedangDiedit;

    const fileInput = document.getElementById("editPtLogoFile");
    let logoImgBaru = pt.logoImg || "";

    if (fileInput && fileInput.files && fileInput.files[0]) {
        const file = fileInput.files[0];
        if (!file.type.startsWith("image/")) {
            notifAman("File logo harus berupa gambar.");
            return;
        }
        if (file.size > MAKS_UKURAN_LOGO_BYTES) {
            notifAman("Ukuran logo maksimal 400 KB.");
            return;
        }
        logoImgBaru = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.readAsDataURL(file);
        });
    }

    const updatedData = {
        nama: document.getElementById("editPtNama")?.value.trim() || pt.nama,
        logo: document.getElementById("editPtLogoText")?.value.trim() || pt.logo,
        logoImg: logoImgBaru,
        industri: document.getElementById("editPtIndustri")?.value.trim() || "Umum",
        jumlahPegawai: document.getElementById("editPtPegawai")?.value.trim() || "10 - 50 pegawai",
        profilPt: document.getElementById("editPtProfil")?.value.trim() || "",
        alamat: document.getElementById("editPtAlamat")?.value.trim() || "",
        email: document.getElementById("editPtEmail")?.value.trim() || "",
        wa: document.getElementById("editPtWa")?.value.trim() || "",
        website: document.getElementById("editPtWebsite")?.value.trim() || "",
        verified: Boolean(document.getElementById("editPtVerified")?.checked)
    };

    try {
        if (pt.id) {
            await updateDoc(doc(db, "profilPT", String(pt.id)), updatedData);
        } else {
            await addDoc(collection(db, "profilPT"), updatedData);
        }
        ptSedangDiedit = null;
        tutupEditorPtInline();
        renderAdminDaftarPT();
        notifAman("Profil perusahaan berhasil diperbarui!");
    } catch (err) {
        notifAman("Gagal menyimpan profil PT: " + err.message);
    }
}

function renderAdminDaftarPT() {
    const container = document.getElementById("adminDaftarPtContainer");
    if (!container) return;

    pastikanHeaderPanelAdmin();

    let ptToolbar = document.getElementById("adminPtToolbar");
    if (!ptToolbar) {
        ptToolbar = document.createElement("div");
        ptToolbar.id = "adminPtToolbar";
        ptToolbar.className = "admin-pt-toolbar";
        container.parentNode.insertBefore(ptToolbar, container);
    }

    const daftarPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT : [];
    ptToolbar.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;">
            <input type="text" id="adminFilterPtInput" class="search-input admin-compact-search" placeholder="Cari PT (${daftarPt.length} terdaftar)..." value="${escapeHTML(adminPtSearchKeyword)}">
            <button type="button" onclick="pilihModeKelolaAdmin('tambah')" class="btn-mini-admin admin-btn-compact" style="background:var(--color-primary);padding:9px 10px;">+ Tambah Loker</button>
        </div>
    `;

    const ptInput = document.getElementById("adminFilterPtInput");
    if (ptInput) {
        ptInput.oninput = (e) => {
            adminPtSearchKeyword = e.target.value;
            renderAdminDaftarPT();
            const el = document.getElementById("adminFilterPtInput");
            if (el) {
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }
        };
    }

    renderEditorPtInline(container);

    container.className = "loker-container admin-compact-list";
    container.innerHTML = "";

    if (daftarPt.length === 0) {
        container.innerHTML = `<div style="text-align:center;padding:1.25rem;color:var(--text-muted);font-size:12px;background:var(--card-bg);border:1px solid var(--border-color);border-radius:12px;font-weight:700;">Belum ada data perusahaan terdaftar.</div>`;
        terapkanVisibilitasBagianAdmin();
        return;
    }

    const filteredPt = daftarPt.filter(pt => {
        if (!adminPtSearchKeyword.trim()) return true;
        const kw = adminPtSearchKeyword.toLowerCase();
        return (pt.nama || "").toLowerCase().includes(kw) ||
               (pt.industri || "").toLowerCase().includes(kw) ||
               (pt.alamat || "").toLowerCase().includes(kw);
    });

    if (filteredPt.length === 0) {
        container.innerHTML = `<div style="text-align:center;padding:1.25rem;color:var(--text-muted);font-size:12px;background:var(--card-bg);border:1px solid var(--border-color);border-radius:12px;font-weight:700;">Tidak ada PT sesuai pencarian.</div>`;
        terapkanVisibilitasBagianAdmin();
        return;
    }

    filteredPt.forEach(pt => {
        const namaAman = escapeHTML(pt.nama || "");
        const industriAman = escapeHTML(pt.industri || "Umum");
        const pegawaiAman = escapeHTML(pt.jumlahPegawai || "-");
        const inisialAman = escapeHTML((pt.logo || pt.nama || "PT").substring(0, 2).toUpperCase());
        const idJs = escapeJsArg(pt.id || "");
        const namaJs = escapeJsArg(pt.nama || "");

        const logoContent = pt.logoImg ? `<img src="${escapeHTML(pt.logoImg)}" alt="${namaAman}">` : inisialAman;
        const verifiedBadge = pt.verified ? `<span class="verified-badge">✓</span>` : '';
        const tombolHapus = pt.id
            ? `<button type="button" onclick="hapusProfilPTAdmin('${idJs}', '${namaJs}')" class="btn-mini-admin admin-btn-compact" style="background:#ef4444;">Hapus</button>`
            : '';

        const card = document.createElement("div");
        card.className = "loker-card admin-pt-card";
        card.innerHTML = `
            <div class="admin-pt-row">
                <div class="admin-pt-left">
                    <div class="company-logo-box admin-pt-logo">${logoContent}</div>
                    <div class="admin-pt-meta">
                        <div class="admin-pt-name">${namaAman} ${verifiedBadge}</div>
                        <div class="admin-pt-sub">${industriAman} &bull; ${pegawaiAman}</div>
                    </div>
                </div>
                <div class="admin-pt-actions">
                    <button type="button" onclick="bukaEditProfilPT('${idJs}', '${namaJs}')" class="btn-mini-admin admin-btn-compact" style="background:#0ea5e9;">Edit</button>
                    ${tombolHapus}
                </div>
            </div>
        `;
        container.appendChild(card);
    });

    terapkanVisibilitasBagianAdmin();
}

function hapusProfilPTAdmin(id, namaPt) {
    if (!id) return;
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    popupAman({
        judul: "Hapus Profil Perusahaan",
        tipe: "danger",
        isiHTML: `Hapus data perusahaan <strong>${escapeHTML(namaPt || "")}</strong> dari direktori?`,
        tombolBatal: "Batal",
        tombolOk: "Ya, Hapus",
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            try {
                await deleteDoc(doc(db, "profilPT", String(id)));
                if (ptSedangDiedit && String(ptSedangDiedit.id) === String(id)) tutupEditorPtInline();
                notifAman("Profil perusahaan berhasil dihapus.");
                return true;
            } catch (err) {
                notifAman("Gagal menghapus PT: " + err.message);
                return false;
            }
        }
    });
}

// =========================================
// SHARE FORMAT WA & TIKTOK / IG
// =========================================
function salinFormatShareAdmin(platform, itemObj = null, dariPublikasi = false) {
    let data = itemObj;
    if (!data) {
        const perusahaan = document.getElementById("adminPerusahaan")?.value.trim() || "Perusahaan Mitra";
        const posisi = document.getElementById("adminPosisi")?.value.trim() || "Posisi Terbuka";
        const wilayah = document.getElementById("adminWilayah")?.value.trim() || "Bandung Raya";
        const jenisKerja = document.getElementById("adminJenisKerja")?.value || "Full Time";
        const deadlineRaw = document.getElementById("adminDeadline")?.value || "";
        const deadline = normalisasiTanggalDeadline(deadlineRaw) || "Tanpa Deadline";
        let pendidikan = document.getElementById("adminPendidikanSelect")?.value || "SMA/SMK Sederajat";
        if (pendidikan === "Lainnya") pendidikan = document.getElementById("adminPendidikanManual")?.value.trim() || "Semua Jurusan";
        const syaratRaw = document.getElementById("adminSyarat")?.value.trim() || "";
        const syaratList = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean) : ["Disiplin & Bertanggung jawab"];
        const email = document.getElementById("adminEmail")?.value.trim() || "";
        const wa = document.getElementById("adminWa")?.value.trim() || "";
        const website = document.getElementById("adminWebsite")?.value.trim() || "";
        const formLoker = document.getElementById("adminFormLoker")?.value.trim() || "";
        const editId = document.getElementById("adminEditId")?.value || "";
        data = { id: editId || "", perusahaan, posisi, wilayah, jenisKerja, pendidikan, deadline, syarat: syaratList, email, wa, website, formLoker };
    }

    const deadlineTeks = normalisasiTanggalDeadline(data.deadline) || "Tanpa Deadline";
    const urlObj = new URL(window.location.href);
    urlObj.hash = '';
    if (data.id) urlObj.searchParams.set('id', String(data.id));
    else urlObj.searchParams.delete('id');
    const linkPortal = urlObj.toString();

    const poinCeklis = (Array.isArray(data.syarat) ? data.syarat : [data.syarat])
        .filter(Boolean)
        .map(s => `✅ ${s}`)
        .join("\n");

    let teksFinal = "";
    if (platform === 'wa') {
        teksFinal = `Informasi Lowongan Kerja 💼✨\n\n🏢 Perusahaan : ${data.perusahaan}\n👷‍♂️ Posisi : ${data.posisi}\n🎓 Pendidikan : ${data.pendidikan}\n⏳ Batas Lamaran : ${deadlineTeks}\n\nKualifikasi:\n${poinCeklis}\n\n👉 Daftar sekarang sebelum kuota penuh\n${linkPortal}`;
    } else {
        teksFinal = `INFO LOKER TERUPDATE BANDUNG RAYA & CIMAHI!\n\n${data.perusahaan} lagi buka lowongan posisi ${data.posisi} (${data.pendidikan}) penempatan ${data.wilayah} (${deadlineTeks}).\n\nCek syarat lengkap & langsung kirim lamaran 1-klik lewat link di bio @loker.baraya!\n\n#lokerbandung #lokercimahi #lokerkbb #lokerbandungraya #lokerbaraya #infoloker #lokerpabrik #lokersma #lokersmk`;
    }

    const judulPopup = dariPublikasi
        ? "Dipublikasikan! Salin Format Share WA"
        : (platform === 'wa' ? "Format Share Grup WA" : "Caption TikTok / IG");

    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(teksFinal).then(() => {
            notifAman(
                dariPublikasi
                    ? "Lowongan terbit & format share WA (+ link postingan) otomatis disalin!"
                    : (platform === 'wa' ? "Format Share Grup WA disalin!" : "Caption TikTok/IG disalin!")
            );
        }).catch(() => {
            popupAman({
                judul: judulPopup,
                isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${escapeHTML(teksFinal)}</textarea>`,
                tombolBatal: "",
                tombolOk: "Tutup"
            });
        });
    } else {
        popupAman({
            judul: judulPopup,
            isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${escapeHTML(teksFinal)}</textarea>`,
            tombolBatal: "",
            tombolOk: "Tutup"
        });
    }
}

// =========================================
// BACKUP & RESTORE JSON
// =========================================
function exportDatabaseJSON() {
    const payload = {
        exportedAt: new Date().toISOString(),
        app: "LokerBaraya",
        dataProfilPT: window.dataProfilPT || [],
        dataLoker: window.dataLoker || [],
        daftarGrupWA: window.daftarGrupWA || []
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const tgl = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Backup_LokerBaraya_${tgl}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notifAman("Backup JSON berhasil diunduh!");
}

function importDatabaseJSON(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const sesi = cekSesiAdminAktif();
    if (!sesi) {
        event.target.value = "";
        return;
    }
    const { db } = sesi;
    const namaFileAman = escapeHTML(file.name);

    popupAman({
        judul: "Pulihkan Database JSON",
        tipe: "danger",
        isiHTML: `File <strong>${namaFileAman}</strong> akan menimpa/menambah data ke Firestore. Lanjutkan?`,
        tombolBatal: "Batal",
        tombolOk: "Ya, Pulihkan",
        kelasTombolOk: "btn-popup-confirm",
        onConfirm: () => {
            const reader = new FileReader();
            reader.onload = async function(e) {
                try {
                    const parsed = JSON.parse(e.target.result);
                    if (Array.isArray(parsed.dataLoker) && Array.isArray(parsed.dataProfilPT)) {
                        for (const pt of parsed.dataProfilPT) {
                            const ptData = { ...pt };
                            delete ptData.id;
                            const ptExist = (window.dataProfilPT || []).find(p => (p.nama || "").toLowerCase() === String(pt.nama || "").toLowerCase());
                            if (ptExist && ptExist.id) await updateDoc(doc(db, "profilPT", String(ptExist.id)), ptData);
                            else await addDoc(collection(db, "profilPT"), ptData);
                        }
                        for (const loker of parsed.dataLoker) {
                            const lokerData = { ...loker };
                            delete lokerData.id;
                            lokerData.createdAt = lokerData.createdAt || Date.now();
                            await addDoc(collection(db, "loker"), lokerData);
                        }
                        if (Array.isArray(parsed.daftarGrupWA)) {
                            for (const grup of parsed.daftarGrupWA) {
                                await addDoc(collection(db, "waGroups"), { nama: grup.nama, link: grup.link });
                            }
                        }
                        notifAman("Database berhasil dipulihkan ke Firestore!");
                    } else {
                        notifAman("Format file JSON tidak valid!");
                    }
                } catch (err) {
                    console.error(err);
                    notifAman("Gagal membaca atau mengunggah file JSON.");
                }
                event.target.value = "";
            };
            reader.readAsText(file);
            return true;
        }
    });
    event.target.value = "";
}

// =========================================
// DAFTAR LOKER ADMIN + BADGE DEADLINE OTOMATIS
// =========================================
function setFilterStatusLokerAdmin(statusBaru) {
    adminLokerStatusFilter = statusBaru || "all";
    renderAdminDaftarLoker();
}

function cocokFilterStatusLokerAdmin(item) {
    const infoDl = getInfoDeadlineBadge(item);
    if (adminLokerStatusFilter === "open") return !infoDl.isClosed;
    if (adminLokerStatusFilter === "closed") return infoDl.isClosed;
    if (adminLokerStatusFilter === "no_deadline") return !infoDl.isClosed && !infoDl.hasDeadline;
    if (adminLokerStatusFilter === "has_deadline") return !infoDl.isClosed && infoDl.hasDeadline;
    if (adminLokerStatusFilter === "pinned") return Boolean(item.isPin);
    return true;
}

function renderAdminDaftarLoker() {
    const container = document.getElementById("adminDaftarLokerContainer");
    if (!container) return;

    pastikanHeaderPanelAdmin();

    let searchWrap = document.getElementById("adminLokerSearchWrap");
    if (!searchWrap) {
        searchWrap = document.createElement("div");
        searchWrap.id = "adminLokerSearchWrap";
        searchWrap.style.marginBottom = "10px";
        container.parentNode.insertBefore(searchWrap, container);
    }

    const daftarSemua = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const countAll = daftarSemua.length;
    const countOpen = daftarSemua.filter(l => !getInfoDeadlineBadge(l).isClosed).length;
    const countClosed = daftarSemua.filter(l => getInfoDeadlineBadge(l).isClosed).length;
    const countNoDl = daftarSemua.filter(l => !getInfoDeadlineBadge(l).isClosed && !getInfoDeadlineBadge(l).hasDeadline).length;
    const countHasDl = daftarSemua.filter(l => !getInfoDeadlineBadge(l).isClosed && getInfoDeadlineBadge(l).hasDeadline).length;
    const countPinned = daftarSemua.filter(l => Boolean(l.isPin)).length;

    const chips = [
        { key: "all", label: `Semua (${countAll})` },
        { key: "open", label: `Buka (${countOpen})` },
        { key: "no_deadline", label: `Tanpa DL (${countNoDl})` },
        { key: "has_deadline", label: `Ada DL (${countHasDl})` },
        { key: "closed", label: `Tutup (${countClosed})` },
        { key: "pinned", label: `Ter-pin (${countPinned})` }
    ];

    const chipsHTML = chips.map(c => {
        const aktif = adminLokerStatusFilter === c.key;
        return `
            <button type="button" onclick="setFilterStatusLokerAdmin('${c.key}')"
                style="padding:5px 9px;border-radius:999px;font-size:10px;font-weight:800;cursor:pointer;border:1px solid ${aktif ? 'var(--color-primary)' : 'var(--border-color)'};background:${aktif ? 'var(--color-primary)' : 'var(--card-bg)'};color:${aktif ? '#ffffff' : 'var(--text-main)'};">
                ${escapeHTML(c.label)}
            </button>
        `;
    }).join("");

    searchWrap.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;">
            <input type="text" id="adminFilterLokerInput" class="search-input admin-compact-search" placeholder="Cari loker (posisi / PT / wilayah)..." value="${escapeHTML(adminSearchKeyword)}">
            <button type="button" onclick="pilihModeKelolaAdmin('tambah')" class="btn-mini-admin admin-btn-compact" style="background:var(--color-primary);padding:9px 10px;">+ Tambah Loker</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
            ${chipsHTML}
        </div>
    `;

    const filterInput = document.getElementById("adminFilterLokerInput");
    if (filterInput) {
        filterInput.oninput = (e) => {
            adminSearchKeyword = e.target.value;
            renderAdminDaftarLoker();
            const el = document.getElementById("adminFilterLokerInput");
            if (el) {
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }
        };
    }

    renderEditorLokerInline(container);

    container.className = "loker-container admin-compact-list";
    container.innerHTML = "";

    const filteredLoker = daftarSemua.filter(item => {
        if (!cocokFilterStatusLokerAdmin(item)) return false;
        if (!adminSearchKeyword.trim()) return true;
        const kw = adminSearchKeyword.toLowerCase();
        return (item.posisi || "").toLowerCase().includes(kw) ||
               (item.perusahaan || "").toLowerCase().includes(kw) ||
               (item.wilayah || "").toLowerCase().includes(kw);
    });

    if (filteredLoker.length === 0) {
        container.innerHTML = `<div style="text-align:center;padding:1.25rem;color:var(--text-muted);font-size:12px;background:var(--card-bg);border:1px solid var(--border-color);border-radius:12px;font-weight:700;">Belum ada lowongan sesuai pencarian atau filter status.</div>`;
        terapkanVisibilitasBagianAdmin();
        return;
    }

    filteredLoker.forEach(item => {
        const infoDl = getInfoDeadlineBadge(item);
        const isClosed = infoDl.isClosed;
        const statusLabel = isClosed ? `<span class="badge-closed">${escapeHTML(infoDl.label)}</span>` : `<span class="badge-applied">Buka</span>`;
        const deadlineBadgeHTML = `<span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:${infoDl.bg};color:${infoDl.color};border:1px solid ${infoDl.border};">${escapeHTML(infoDl.label)}</span>`;
        const pinTag = item.isPin ? `<span class="job-type-tag" style="background:#fef3c7;color:#b45309;border-color:#f59e0b;">PIN</span>` : '';

        const totalKlik = Number(item.totalKlikLamar) || 0;
        const klikWa = Number(item.klikWa) || 0;
        const klikEmail = Number(item.klikEmail) || 0;
        const klikWeb = Number(item.klikWeb) || 0;
        const klikForm = Number(item.klikForm) || 0;

        const idJs = escapeJsArg(item.id || "");
        const posisiAman = escapeHTML(item.posisi || "");
        const perusahaanAman = escapeHTML(item.perusahaan || "");
        const wilayahAman = escapeHTML(item.wilayah || "");
        const jenisKerjaAman = escapeHTML(item.jenisKerja || "Full Time");
        const prefAman = escapeHTML(item.pref || "WFO");

        const card = document.createElement("div");
        card.className = `loker-card admin-loker-card ${isClosed ? 'closed' : ''}`;
        card.innerHTML = `
            <div class="admin-loker-head">
                <div class="admin-loker-main">
                    <div class="admin-loker-tags">
                        ${statusLabel}
                        ${deadlineBadgeHTML}
                        ${pinTag}
                        <span class="job-type-tag">${jenisKerjaAman}</span>
                        <span class="admin-loker-pref">${prefAman}</span>
                        <span class="admin-loker-loc">${wilayahAman}</span>
                    </div>
                    <h2 class="admin-loker-title">${posisiAman}</h2>
                </div>
                <div class="admin-loker-top-btns">
                    <button type="button" onclick="duplikatLowongan('${idJs}')" class="btn-mini-admin admin-btn-compact" style="background:#8b5cf6;" title="Duplikat Loker">Duplikat</button>
                    <button type="button" onclick="editLowongan('${idJs}')" class="btn-mini-admin admin-btn-compact" style="background:#0ea5e9;">Edit</button>
                    <button type="button" onclick="hapusLowongan('${idJs}')" class="btn-mini-admin admin-btn-compact" style="background:#ef4444;">Hapus</button>
                </div>
            </div>

            <div class="admin-loker-subrow">
                <span class="company-name admin-loker-pt">${perusahaanAman}</span>
                <span class="admin-loker-exp">${escapeHTML(infoDl.teksExp)}</span>
            </div>

            <div class="admin-loker-stats">
                <span class="admin-loker-stats-total">Klik Lamar: ${totalKlik}x</span>
                <span class="admin-loker-stats-detail">WA:${klikWa} &bull; Em:${klikEmail} &bull; Web:${klikWeb} &bull; Form:${klikForm}</span>
            </div>

            <div class="admin-loker-actions">
                <button type="button" onclick="toggleStatusBukaLowongan('${idJs}')" class="btn-mini-admin admin-btn-compact" style="background:${isClosed ? '#16a34a' : '#f59e0b'};">${isClosed ? 'Buka Lagi' : 'Tutup'}</button>
                <button type="button" onclick="salinFormatShareById('${idJs}', 'wa')" class="btn-mini-admin admin-btn-compact" style="background:#22c55e;">Salin WA</button>
                <button type="button" onclick="salinFormatShareById('${idJs}', 'tiktok')" class="btn-mini-admin admin-btn-compact" style="background:#0f172a;">TikTok</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '1:1')" class="btn-mini-admin admin-btn-compact" style="background:#10b981;">1:1</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '3:4')" class="btn-mini-admin admin-btn-compact" style="background:#0284c7;">3:4</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '9:16')" class="btn-mini-admin admin-btn-compact" style="background:#7c3aed;">9:16</button>
            </div>
        `;
        container.appendChild(card);
    });

    terapkanVisibilitasBagianAdmin();
}

function salinFormatShareById(id, platform) {
    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const item = daftar.find(l => String(l.id) === String(id));
    if (item) salinFormatShareAdmin(platform, item, false);
}

function unduhPosterById(id, rasio = "1:1") {
    const daftar = Array.isArray(window.dataLoker) ? window.dataLoker : [];
    const item = daftar.find(l => String(l.id) === String(id));
    if (!item) return;
    const pt = typeof window.ambilProfilPT === "function" ? window.ambilProfilPT(item.perusahaan) : {};
    const payload = {
        ...item,
        deadline: normalisasiTanggalDeadline(item.deadline) || "Tanpa Deadline",
        logoText: pt.logo || item.perusahaan.substring(0, 2).toUpperCase(),
        logoImg: pt.logoImg || ""
    };
    if (rasio === "9:16") buatDanUnduhPoster9x16(payload);
    else if (rasio === "3:4" || rasio === "4:3") buatDanUnduhPoster3x4(payload);
    else buatDanUnduhPosterCanvas(payload);
}

function unduhPosterDariAdmin(rasio = "1:1") {
    const perusahaan = document.getElementById("adminPerusahaan")?.value.trim() || "Perusahaan Mitra";
    const logoText = document.getElementById("adminLogoText")?.value.trim() || perusahaan.substring(0, 2).toUpperCase();
    const logoImg = document.getElementById("adminLogoData")?.value.trim() || "";
    const posisi = document.getElementById("adminPosisi")?.value.trim() || "Posisi Pekerjaan";
    const wilayah = document.getElementById("adminWilayah")?.value.trim() || "Bandung Raya";
    const jenisKerja = document.getElementById("adminJenisKerja")?.value || "Full Time";
    const pref = document.getElementById("adminPrefKerja")?.value || "WFO";
    const deadlineRaw = document.getElementById("adminDeadline")?.value || "";
    const deadline = normalisasiTanggalDeadline(deadlineRaw) || "Tanpa Deadline";
    const email = document.getElementById("adminEmail")?.value.trim() || "";
    const wa = document.getElementById("adminWa")?.value.trim() || "";
    const website = document.getElementById("adminWebsite")?.value.trim() || "";
    const formLoker = document.getElementById("adminFormLoker")?.value.trim() || "";

    let pendidikan = document.getElementById("adminPendidikanSelect")?.value || "SMA/SMK Sederajat";
    if (pendidikan === "Lainnya") pendidikan = document.getElementById("adminPendidikanManual")?.value.trim() || "SMA/SMK Sederajat";

    const syaratRaw = document.getElementById("adminSyarat")?.value.trim() || "";
    const syaratList = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean) : ["Disiplin & Bertanggung jawab"];

    const payload = { perusahaan, logoText, logoImg, posisi, wilayah, jenisKerja, pref, pendidikan, deadline, syarat: syaratList, email, wa, website, formLoker };

    if (rasio === "9:16") buatDanUnduhPoster9x16(payload);
    else if (rasio === "3:4" || rasio === "4:3") buatDanUnduhPoster3x4(payload);
    else buatDanUnduhPosterCanvas(payload);
}

// =========================================
// GENERATOR POSTER (9:16, 3:4, 1:1)
// =========================================
function buatDanUnduhPoster9x16(item) {
    const canvas = document.getElementById("posterCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = 1080;
    canvas.height = 1920;

    const bgGradient = ctx.createLinearGradient(0, 0, 1080, 1920);
    bgGradient.addColorStop(0, "#050d2e");
    bgGradient.addColorStop(0.5, "#0000b3");
    bgGradient.addColorStop(1, "#091540");
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.fillStyle = "rgba(59, 130, 246, 0.14)";
    ctx.beginPath(); ctx.arc(960, 150, 320, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(110, 1780, 260, 0, Math.PI * 2); ctx.fill();

    gambarVektorGedungSate(ctx, 540, 345, 1.05, "rgba(255, 255, 255, 0.12)");

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 38px sans-serif";
    ctx.fillText("LOKER BARAYA", 70, 145);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 20px sans-serif";
    ctx.fillText("PORTAL LOWONGAN KERJA BANDUNG RAYA", 70, 180);

    drawRoundedBox(ctx, 735, 110, 275, 62, 16, "#f97316", "#ffffff", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WE ARE HIRING", 872, 150);
    ctx.textAlign = "left";

    drawRoundedBox(ctx, 64, 345, 952, 1295, 32, "#ffffff", "#3b82f6", 5);
    drawRoundedBox(ctx, 104, 392, 132, 132, 22, "#eff6ff", "#1d4ed8", 3);

    const lanjutkanLayout9x16 = () => {
        ctx.fillStyle = "#1e3a8a";
        ctx.font = "800 29px sans-serif";
        ctx.fillText(item.perusahaan.toUpperCase(), 260, 436);

        const pendLabel = (item.pendidikan || "SMA/SMK").toUpperCase();
        ctx.font = "900 21px sans-serif";
        const pendWidth = ctx.measureText(pendLabel).width + 38;
        drawRoundedBox(ctx, 260, 462, pendWidth, 46, 12, "#dbeafe", "#1d4ed8", 2);
        ctx.fillStyle = "#1d4ed8";
        ctx.fillText(pendLabel, 279, 492);

        const tipeLabel = `${item.jenisKerja || "Full Time"} • ${item.pref || "WFO"}`.toUpperCase();
        const tipeX = 260 + pendWidth + 14;
        const tipeWidth = ctx.measureText(tipeLabel).width + 38;
        drawRoundedBox(ctx, tipeX, 462, tipeWidth, 46, 12, "#ffedd5", "#f97316", 2);
        ctx.fillStyle = "#c2410c";
        ctx.fillText(tipeLabel, tipeX + 19, 492);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 58px sans-serif";
        const akhirYJudul = wrapText(ctx, item.posisi, 104, 605, 872, 68);

        const garisY = Math.max(akhirYJudul + 28, 665);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(104, garisY); ctx.lineTo(976, garisY); ctx.stroke();

        const infoY = garisY + 54;
        ctx.fillStyle = "#64748b";
        ctx.font = "800 20px sans-serif";
        ctx.fillText("PENEMPATAN", 104, infoY);
        ctx.fillText("BATAS LAMARAN", 675, infoY);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 27px sans-serif";
        const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 104, infoY + 42, 540, 36);

        const dlTeksPoster = normalisasiTanggalDeadline(item.deadline) || "Tanpa Deadline";
        ctx.fillStyle = dlTeksPoster === "Tanpa Deadline" ? "#15803d" : "#dc2626";
        ctx.font = "900 27px sans-serif";
        ctx.fillText(dlTeksPoster, 675, infoY + 42);

        const boxY = Math.max(akhirYWilayah + 36, infoY + 82);
        const boxHeight = 1480 - boxY;
        drawRoundedBox(ctx, 104, boxY, 872, boxHeight, 20, "#f8fafc", "#1d4ed8", 2.5);

        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 25px sans-serif";
        ctx.fillText("KUALIFIKASI PELAMAR:", 138, boxY + 48);

        ctx.fillStyle = "#1e293b";
        ctx.font = "700 25px sans-serif";
        let syaratList = Array.isArray(item.syarat) ? item.syarat : [item.syarat];
        let yPos = boxY + 96;
        syaratList.slice(0, 9).forEach((s) => {
            if (yPos < boxY + boxHeight - 24) {
                ctx.fillStyle = "#f97316";
                ctx.fillRect(138, yPos - 16, 12, 12);
                ctx.fillStyle = "#1e293b";
                const teksSyarat = s.length > 52 ? s.substring(0, 49) + "..." : s;
                ctx.fillText(teksSyarat, 164, yPos);
                yPos += 48;
            }
        });

        drawRoundedBox(ctx, 104, 1506, 872, 92, 18, "#eff6ff", "#1d4ed8", 2.5);
        ctx.fillStyle = "#1e3a8a";
        ctx.font = "900 26px sans-serif";
        ctx.textAlign = "center";
        const ctaText = item.wa
            ? `KIRIM LAMARAN VIA WA: ${item.wa}`
            : (item.email
                ? `EMAIL HRD: ${item.email}`
                : (item.formLoker ? "LAMAR VIA FORM LOKER DI PORTAL LOKER BARAYA" : "LAMAR ONLINE 1-KLIK DI PORTAL LOKER BARAYA"));
        ctx.fillText(ctaText, 540, 1562);
        ctx.textAlign = "left";

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 28px sans-serif";
        ctx.fillText("Cek Link di Bio / Story!", 70, 1730);
        ctx.fillStyle = "#fdba74";
        ctx.font = "800 24px sans-serif";
        ctx.fillText("IG & TikTok: @loker.baraya", 70, 1770);

        const headerLogoImg = new Image();
        headerLogoImg.crossOrigin = "anonymous";
        headerLogoImg.onload = function() {
            const targetHeight = 82;
            const targetWidth = targetHeight * (headerLogoImg.width / headerLogoImg.height);
            ctx.drawImage(headerLogoImg, 1010 - targetWidth, 1698, targetWidth, targetHeight);
            eksporDanUnduhCanvas(item, "9x16");
        };
        headerLogoImg.onerror = () => eksporDanUnduhCanvas(item, "9x16");
        headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
    };

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.crossOrigin = "anonymous";
        ptImg.onload = function() {
            ctx.drawImage(ptImg, 114, 402, 112, 112);
            lanjutkanLayout9x16();
        };
        ptImg.onerror = () => {
            ctx.fillStyle = "#1d4ed8";
            ctx.font = "900 42px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(item.logoText || "PT", 170, 472);
            ctx.textAlign = "left";
            lanjutkanLayout9x16();
        };
        ptImg.src = item.logoImg;
    } else {
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 42px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(item.logoText || "PT", 170, 472);
        ctx.textAlign = "left";
        lanjutkanLayout9x16();
    }
}

function buatDanUnduhPoster3x4(item) {
    const canvas = document.getElementById("posterCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = 1080;
    canvas.height = 1440;

    const bgGradient = ctx.createLinearGradient(0, 0, 1080, 1440);
    bgGradient.addColorStop(0, "#050d2e");
    bgGradient.addColorStop(0.55, "#0000b3");
    bgGradient.addColorStop(1, "#091540");
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, 1080, 1440);

    ctx.fillStyle = "rgba(59, 130, 246, 0.14)";
    ctx.beginPath(); ctx.arc(960, 120, 280, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(110, 1340, 230, 0, Math.PI * 2); ctx.fill();

    gambarVektorGedungSate(ctx, 540, 240, 0.92, "rgba(255, 255, 255, 0.12)");

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 36px sans-serif";
    ctx.fillText("LOKER BARAYA", 70, 118);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 18px sans-serif";
    ctx.fillText("PORTAL LOWONGAN KERJA BANDUNG RAYA", 70, 150);

    drawRoundedBox(ctx, 735, 92, 275, 58, 16, "#f97316", "#ffffff", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WE ARE HIRING", 872, 129);
    ctx.textAlign = "left";

    drawRoundedBox(ctx, 64, 240, 952, 1020, 30, "#ffffff", "#3b82f6", 5);
    drawRoundedBox(ctx, 104, 280, 124, 124, 20, "#eff6ff", "#1d4ed8", 3);

    const lanjutkanLayout3x4 = () => {
        ctx.fillStyle = "#1e3a8a";
        ctx.font = "800 28px sans-serif";
        ctx.fillText(item.perusahaan.toUpperCase(), 252, 322);

        const pendLabel = (item.pendidikan || "SMA/SMK").toUpperCase();
        ctx.font = "900 20px sans-serif";
        const pendWidth = ctx.measureText(pendLabel).width + 36;
        drawRoundedBox(ctx, 252, 346, pendWidth, 44, 12, "#dbeafe", "#1d4ed8", 2);
        ctx.fillStyle = "#1d4ed8";
        ctx.fillText(pendLabel, 270, 375);

        const tipeLabel = `${item.jenisKerja || "Full Time"} • ${item.pref || "WFO"}`.toUpperCase();
        const tipeX = 252 + pendWidth + 12;
        const tipeWidth = ctx.measureText(tipeLabel).width + 36;
        drawRoundedBox(ctx, tipeX, 346, tipeWidth, 44, 12, "#ffedd5", "#f97316", 2);
        ctx.fillStyle = "#c2410c";
        ctx.fillText(tipeLabel, tipeX + 18, 375);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 54px sans-serif";
        const akhirYJudul = wrapText(ctx, item.posisi, 104, 475, 872, 62);

        const garisY = Math.max(akhirYJudul + 24, 535);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(104, garisY); ctx.lineTo(976, garisY); ctx.stroke();

        const infoY = garisY + 46;
        ctx.fillStyle = "#64748b";
        ctx.font = "800 18px sans-serif";
        ctx.fillText("PENEMPATAN", 104, infoY);
        ctx.fillText("BATAS LAMARAN", 675, infoY);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 25px sans-serif";
        const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 104, infoY + 38, 540, 34);

        const dlTeksPoster = normalisasiTanggalDeadline(item.deadline) || "Tanpa Deadline";
        ctx.fillStyle = dlTeksPoster === "Tanpa Deadline" ? "#15803d" : "#dc2626";
        ctx.font = "900 25px sans-serif";
        ctx.fillText(dlTeksPoster, 675, infoY + 38);

        const boxY = Math.max(akhirYWilayah + 28, infoY + 72);
        const boxHeight = 1126 - boxY;
        drawRoundedBox(ctx, 104, boxY, 872, boxHeight, 18, "#f8fafc", "#1d4ed8", 2.5);

        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 23px sans-serif";
        ctx.fillText("KUALIFIKASI PELAMAR:", 136, boxY + 40);

        ctx.fillStyle = "#1e293b";
        ctx.font = "700 23px sans-serif";
        let syaratList = Array.isArray(item.syarat) ? item.syarat : [item.syarat];
        let yPos = boxY + 82;
        syaratList.slice(0, 7).forEach((s) => {
            if (yPos < boxY + boxHeight - 20) {
                ctx.fillStyle = "#f97316";
                ctx.fillRect(136, yPos - 14, 11, 11);
                ctx.fillStyle = "#1e293b";
                const teksSyarat = s.length > 52 ? s.substring(0, 49) + "..." : s;
                ctx.fillText(teksSyarat, 160, yPos);
                yPos += 42;
            }
        });

        drawRoundedBox(ctx, 104, 1144, 872, 84, 16, "#eff6ff", "#1d4ed8", 2.5);
        ctx.fillStyle = "#1e3a8a";
        ctx.font = "900 24px sans-serif";
        ctx.textAlign = "center";
        const ctaText = item.wa
            ? `KIRIM LAMARAN VIA WA: ${item.wa}`
            : (item.email
                ? `EMAIL HRD: ${item.email}`
                : (item.formLoker ? "LAMAR VIA FORM LOKER DI PORTAL LOKER BARAYA" : "LAMAR ONLINE 1-KLIK DI PORTAL LOKER BARAYA"));
        ctx.fillText(ctaText, 540, 1195);
        ctx.textAlign = "left";

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 26px sans-serif";
        ctx.fillText("Cek Link di Bio / Story!", 70, 1318);
        ctx.fillStyle = "#fdba74";
        ctx.font = "800 22px sans-serif";
        ctx.fillText("IG & TikTok: @loker.baraya", 70, 1354);

        const headerLogoImg = new Image();
        headerLogoImg.crossOrigin = "anonymous";
        headerLogoImg.onload = function() {
            const targetHeight = 76;
            const targetWidth = targetHeight * (headerLogoImg.width / headerLogoImg.height);
            ctx.drawImage(headerLogoImg, 1010 - targetWidth, 1290, targetWidth, targetHeight);
            eksporDanUnduhCanvas(item, "3x4");
        };
        headerLogoImg.onerror = () => eksporDanUnduhCanvas(item, "3x4");
        headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
    };

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.crossOrigin = "anonymous";
        ptImg.onload = function() {
            ctx.drawImage(ptImg, 114, 290, 104, 104);
            lanjutkanLayout3x4();
        };
        ptImg.onerror = () => {
            ctx.fillStyle = "#1d4ed8";
            ctx.font = "900 40px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(item.logoText || "PT", 166, 356);
            ctx.textAlign = "left";
            lanjutkanLayout3x4();
        };
        ptImg.src = item.logoImg;
    } else {
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 40px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(item.logoText || "PT", 166, 356);
        ctx.textAlign = "left";
        lanjutkanLayout3x4();
    }
}

function buatDanUnduhPosterCanvas(item) {
    const canvas = document.getElementById("posterCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = 1080;
    canvas.height = 1080;

    const bgGradient = ctx.createLinearGradient(0, 0, 1080, 1080);
    bgGradient.addColorStop(0, "#050d2e");
    bgGradient.addColorStop(0.55, "#0000b3");
    bgGradient.addColorStop(1, "#091540");
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, 1080, 1080);

    ctx.fillStyle = "rgba(59, 130, 246, 0.14)";
    ctx.beginPath(); ctx.arc(960, 110, 240, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(100, 990, 200, 0, Math.PI * 2); ctx.fill();

    gambarVektorGedungSate(ctx, 540, 175, 0.85, "rgba(255, 255, 255, 0.12)");

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px sans-serif";
    ctx.fillText("LOKER BARAYA", 64, 96);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 16px sans-serif";
    ctx.fillText("PORTAL LOWONGAN KERJA BANDUNG RAYA", 64, 124);

    drawRoundedBox(ctx, 745, 76, 271, 52, 14, "#f97316", "#ffffff", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WE ARE HIRING", 880, 109);
    ctx.textAlign = "left";

    drawRoundedBox(ctx, 64, 175, 952, 745, 28, "#ffffff", "#3b82f6", 5);
    drawRoundedBox(ctx, 98, 205, 104, 104, 18, "#eff6ff", "#1d4ed8", 3);

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.crossOrigin = "anonymous";
        ptImg.onload = function() {
            ctx.drawImage(ptImg, 106, 213, 88, 88);
            lanjutkanLayoutPosterProfesional(ctx, item);
        };
        ptImg.onerror = () => {
            ctx.fillStyle = "#1d4ed8";
            ctx.font = "900 36px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(item.logoText || "PT", 150, 270);
            ctx.textAlign = "left";
            lanjutkanLayoutPosterProfesional(ctx, item);
        };
        ptImg.src = item.logoImg;
    } else {
        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 36px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(item.logoText || "PT", 150, 270);
        ctx.textAlign = "left";
        lanjutkanLayoutPosterProfesional(ctx, item);
    }
}

function lanjutkanLayoutPosterProfesional(ctx, item) {
    ctx.fillStyle = "#1e3a8a";
    ctx.font = "800 25px sans-serif";
    ctx.fillText(item.perusahaan.toUpperCase(), 224, 240);

    const pendLabel = (item.pendidikan || "SMA/SMK").toUpperCase();
    ctx.font = "900 18px sans-serif";
    const pendWidth = ctx.measureText(pendLabel).width + 32;
    drawRoundedBox(ctx, 224, 260, pendWidth, 38, 10, "#dbeafe", "#1d4ed8", 2);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillText(pendLabel, 240, 285);

    const tipeLabel = `${item.jenisKerja || "Full Time"} • ${item.pref || "WFO"}`.toUpperCase();
    const tipeX = 224 + pendWidth + 10;
    const tipeWidth = ctx.measureText(tipeLabel).width + 32;
    drawRoundedBox(ctx, tipeX, 260, tipeWidth, 38, 10, "#ffedd5", "#f97316", 2);
    ctx.fillStyle = "#c2410c";
    ctx.fillText(tipeLabel, tipeX + 16, 285);

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 46px sans-serif";
    const akhirYJudul = wrapText(ctx, item.posisi, 98, 368, 884, 54);

    const garisY = Math.max(akhirYJudul + 16, 418);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(98, garisY); ctx.lineTo(982, garisY); ctx.stroke();

    const infoY = garisY + 34;
    ctx.fillStyle = "#64748b";
    ctx.font = "800 16px sans-serif";
    ctx.fillText("PENEMPATAN", 98, infoY);
    ctx.fillText("BATAS LAMARAN", 680, infoY);

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 22px sans-serif";
    const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 98, infoY + 28, 550, 28);

    const dlTeksPoster = normalisasiTanggalDeadline(item.deadline) || "Tanpa Deadline";
    ctx.fillStyle = dlTeksPoster === "Tanpa Deadline" ? "#15803d" : "#dc2626";
    ctx.font = "900 22px sans-serif";
    ctx.fillText(dlTeksPoster, 680, infoY + 28);

    const boxY = Math.max(akhirYWilayah + 20, infoY + 56);
    const boxHeight = 812 - boxY;
    drawRoundedBox(ctx, 98, boxY, 884, boxHeight, 16, "#f8fafc", "#1d4ed8", 2.5);

    ctx.fillStyle = "#1d4ed8";
    ctx.font = "900 20px sans-serif";
    ctx.fillText("KUALIFIKASI PELAMAR:", 124, boxY + 32);

    ctx.fillStyle = "#1e293b";
    ctx.font = "700 20px sans-serif";
    let syaratList = Array.isArray(item.syarat) ? item.syarat : [item.syarat];
    let yPos = boxY + 66;
    syaratList.slice(0, 6).forEach((s) => {
        if (yPos < boxY + boxHeight - 14) {
            ctx.fillStyle = "#f97316";
            ctx.fillRect(124, yPos - 12, 10, 10);
            ctx.fillStyle = "#1e293b";
            const teksSyarat = s.length > 56 ? s.substring(0, 53) + "..." : s;
            ctx.fillText(teksSyarat, 144, yPos);
            yPos += 34;
        }
    });

    drawRoundedBox(ctx, 98, 826, 884, 70, 14, "#eff6ff", "#1d4ed8", 2.5);
    ctx.fillStyle = "#1e3a8a";
    ctx.font = "900 20px sans-serif";
    ctx.textAlign = "center";
    const ctaText = item.wa
        ? `KIRIM LAMARAN VIA WA: ${item.wa}`
        : (item.email
            ? `EMAIL HRD: ${item.email}`
            : (item.formLoker ? "LAMAR VIA FORM LOKER DI PORTAL LOKER BARAYA" : "LAMAR ONLINE 1-KLIK DI PORTAL LOKER BARAYA"));
    ctx.fillText(ctaText, 540, 868);
    ctx.textAlign = "left";

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 24px sans-serif";
    ctx.fillText("Cek Link di Bio / Story!", 64, 976);
    ctx.fillStyle = "#fdba74";
    ctx.font = "800 20px sans-serif";
    ctx.fillText("IG & TikTok: @loker.baraya", 64, 1008);

    const headerLogoImg = new Image();
    headerLogoImg.crossOrigin = "anonymous";
    headerLogoImg.onload = function() {
        const targetHeight = 68;
        const targetWidth = targetHeight * (headerLogoImg.width / headerLogoImg.height);
        ctx.drawImage(headerLogoImg, 1016 - targetWidth, 954, targetWidth, targetHeight);
        eksporDanUnduhCanvas(item, "1x1");
    };
    headerLogoImg.onerror = () => eksporDanUnduhCanvas(item, "1x1");
    headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
}

function eksporDanUnduhCanvas(item, labelRasio = "1x1") {
    const canvas = document.getElementById("posterCanvas");
    if (!canvas) return;
    canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        const cleanFileName = (item.posisi || "Loker").replace(/[^a-zA-Z0-9]/g, '_');
        link.download = `Poster_${labelRasio}_${cleanFileName}_LokerBaraya.png`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        notifAman(`Poster ${labelRasio} berhasil diunduh!`);
    }, "image/png");
}

function gambarVektorGedungSate(ctx, cx, baseY, scale = 1, color = "rgba(255,255,255,0.12)") {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.fillRect(-380, -10, 760, 12);
    ctx.fillRect(-340, -110, 160, 100);
    ctx.fillRect(-355, -124, 190, 16);
    ctx.fillRect(180, -110, 160, 100);
    ctx.fillRect(165, -124, 190, 16);
    ctx.fillRect(-190, -155, 380, 145);
    ctx.fillRect(-208, -172, 416, 18);
    ctx.fillRect(-14, -295, 28, 125);
    ctx.beginPath(); ctx.moveTo(-28, -295); ctx.lineTo(0, -322); ctx.lineTo(28, -295); ctx.closePath(); ctx.fill();
    const ySate = -352;
    ctx.beginPath(); ctx.moveTo(-22, ySate); ctx.quadraticCurveTo(0, ySate - 16, 22, ySate); ctx.quadraticCurveTo(0, ySate + 12, -22, ySate); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-18, ySate - 2); ctx.quadraticCurveTo(-30, ySate - 24, -22, ySate - 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, ySate - 4); ctx.quadraticCurveTo(-10, ySate - 28, -2, ySate - 36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, ySate - 4); ctx.quadraticCurveTo(8, ySate - 28, 16, ySate - 36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, ySate - 2); ctx.quadraticCurveTo(25, ySate - 24, 32, ySate - 34); ctx.stroke();
    ctx.restore();
}

function drawRoundedBox(ctx, x, y, width, height, radius, fillColor, strokeColor, lineWidth) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    if (fillColor) { ctx.fillStyle = fillColor; ctx.fill(); }
    if (strokeColor && lineWidth > 0) { ctx.lineWidth = lineWidth; ctx.strokeStyle = strokeColor; ctx.stroke(); }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text || "").split(' ');
    let line = '';
    let currentY = y;
    for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + ' ';
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && n > 0) {
            ctx.fillText(line.trim(), x, currentY);
            line = words[n] + ' ';
            currentY += lineHeight;
        } else {
            line = testLine;
        }
    }
    ctx.fillText(line.trim(), x, currentY);
    return currentY;
}

// =========================================
// INISIALISASI AMAN
// =========================================
function jalankanInisialisasiAdminAman() {
    try {
        pastikanHeaderPanelAdmin();
        terapkanVisibilitasBagianAdmin();
        renderBarTemplateDeskripsi();
        pulihkanDraftFormTambahJikaAda();
    } catch (err) {
        tampilkanBannerErrorLayar("Gagal inisialisasi Panel Admin", err?.message || String(err));
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", jalankanInisialisasiAdminAman);
} else {
    jalankanInisialisasiAdminAman();
}

// EXPOSE KE GLOBAL WINDOW
window.bukaLoginAdmin = bukaLoginAdmin;
window.keluarAdmin = keluarAdmin;
window.muatDropdownPtAdmin = muatDropdownPtAdmin;
window.pilihPtDariDropdown = pilihPtDariDropdown;
window.prosesUploadLogoPt = prosesUploadLogoPt;
window.cekPendidikanManual = cekPendidikanManual;
window.cekKategoriManual = cekKategoriManual;
window.simpanLowonganAdmin = simpanLowonganAdmin;
window.resetFormAdmin = resetFormAdmin;
window.editLowongan = editLowongan;
window.tutupEditorLokerInline = tutupEditorLokerInline;
window.simpanEditLokerInline = simpanEditLokerInline;
window.salinFormatShareEditorInline = salinFormatShareEditorInline;
window.unduhPosterEditorInline = unduhPosterEditorInline;
window.duplikatLowongan = duplikatLowongan;
window.toggleStatusBukaLowongan = toggleStatusBukaLowongan;
window.konfirmasiBersihkanLokerKedaluwarsa = konfirmasiBersihkanLokerKedaluwarsa;
window.hapusLowongan = hapusLowongan;
window.renderAdminDaftarLoker = renderAdminDaftarLoker;
window.setFilterStatusLokerAdmin = setFilterStatusLokerAdmin;
window.renderAdminDaftarPT = renderAdminDaftarPT;
window.bukaEditProfilPT = bukaEditProfilPT;
window.tutupEditorPtInline = tutupEditorPtInline;
window.simpanEditProfilPtInline = simpanEditProfilPtInline;
window.hapusProfilPTAdmin = hapusProfilPTAdmin;
window.salinFormatShareAdmin = salinFormatShareAdmin;
window.salinFormatShareById = salinFormatShareById;
window.unduhPosterDariAdmin = unduhPosterDariAdmin;
window.unduhPosterById = unduhPosterById;
window.exportDatabaseJSON = exportDatabaseJSON;
window.importDatabaseJSON = importDatabaseJSON;
window.pilihModeKelolaAdmin = pilihModeKelolaAdmin;
window.terapkanPresetLokerAdmin = terapkanPresetLokerAdmin;
window.pilihPtDariPencarianInstan = pilihPtDariPencarianInstan;
window.bersihkanPencarianPtTambah = bersihkanPencarianPtTambah;
window.renderDaftarCeklisHijauHTML = renderDaftarCeklisHijauHTML;
window.setDeadlineCepatForm = setDeadlineCepatForm;
window.getInfoDeadlineBadge = getInfoDeadlineBadge;
