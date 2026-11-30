// admin.js
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const MAKS_UKURAN_LOGO_BYTES = 400 * 1024; // Maksimal 400 KB agar Firestore tetap ringan

// "tambah" = default form tambah loker | "loker" = daftar kelola loker | "pt" = daftar kelola PT
let modeKelolaAdmin = "tambah";
let ptSedangDiedit = null; // Menyimpan data PT yang sedang diedit inline (bukan popup)
let lokerSedangDiedit = null; // Menyimpan data loker yang sedang diedit inline di tab Kelola Loker (bukan popup)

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

function pastikanFirebaseSiap() {
    if (!window.auth || !window.db) {
        if (window.firebaseConfig) {
            const app = getApps().length > 0 ? getApps()[0] : initializeApp(window.firebaseConfig);
            window.db = getFirestore(app);
            window.auth = getAuth(app);
        }
    }
    return { auth: window.auth, db: window.db };
}

function cekSesiAdminAktif() {
    const { auth, db } = pastikanFirebaseSiap();
    if (!window.isAdminLoggedIn || !auth || !auth.currentUser || !db) {
        tampilkanNotifToast("Sesi admin tidak aktif atau sudah habis. Silakan login ulang!");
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

function cekStatusKedaluwarsaAdmin(item) {
    if (item.buka === false) return true;
    if (!item.deadline) return false;
    const today = new Date().toISOString().split('T')[0];
    return today > item.deadline;
}

// =========================================
// HEADER PANEL ADMIN: KELOLA PT | KELOLA LOKER + STATISTIK TOTAL | BUKA | KLIK LAMAR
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
        if (txt.includes("panel admin")) {
            if (!h.dataset.boundTambahLoker) {
                h.dataset.boundTambahLoker = "1";
                h.style.cursor = "pointer";
                h.title = "Klik untuk kembali ke form Tambah Postingan Loker";
                h.addEventListener("click", () => {
                    pilihModeKelolaAdmin("tambah");
                });
            }
            break;
        }
    }
}

function renderStatistikAdminHTML() {
    const totalLoker = Array.isArray(window.dataLoker) ? window.dataLoker.length : 0;
    const totalAktif = Array.isArray(window.dataLoker)
        ? window.dataLoker.filter(l => !cekStatusKedaluwarsaAdmin(l)).length
        : 0;
    const totalSemuaKlik = Array.isArray(window.dataLoker)
        ? window.dataLoker.reduce((acc, l) => acc + (Number(l.totalKlikLamar) || 0), 0)
        : 0;

    return `
        <div class="admin-stats-strip" style="margin-top: 8px; margin-bottom: 0;">
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color: var(--color-primary);">${totalLoker}</div>
                <div class="admin-stat-lbl">Total</div>
            </div>
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color: #16a34a;">${totalAktif}</div>
                <div class="admin-stat-lbl">Buka</div>
            </div>
            <div class="brutal-card admin-stat-pill">
                <div class="admin-stat-val" style="color: #7c3aed;">${totalSemuaKlik}</div>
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
        headerBlock.style.cssText = "margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-color);";

        if (panelCard) {
            panelCard.appendChild(headerBlock);
        } else {
            fallbackAnchor.parentNode.insertBefore(headerBlock, fallbackAnchor);
        }
    }

    const isPt = modeKelolaAdmin === "pt";
    const isLoker = modeKelolaAdmin === "loker";

    headerBlock.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-width: 340px;">
            <button type="button" id="btnTabKelolaPt" onclick="pilihModeKelolaAdmin('pt')"
                style="padding: 9px 10px; border-radius: 10px; font-size: 12px; font-weight: 800; cursor: pointer; border: 1.5px solid ${isPt ? 'var(--color-primary)' : 'var(--border-color)'}; background: ${isPt ? 'var(--color-primary)' : 'var(--card-bg)'}; color: ${isPt ? '#ffffff' : 'var(--text-main)'};">
                Kelola PT
            </button>
            <button type="button" id="btnTabKelolaLoker" onclick="pilihModeKelolaAdmin('loker')"
                style="padding: 9px 10px; border-radius: 10px; font-size: 12px; font-weight: 800; cursor: pointer; border: 1.5px solid ${isLoker ? 'var(--color-primary)' : 'var(--border-color)'}; background: ${isLoker ? 'var(--color-primary)' : 'var(--card-bg)'}; color: ${isLoker ? '#ffffff' : 'var(--text-main)'};">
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

    const cardTerdekat = inputPatokan.closest("form, .brutal-card, .sub-header-desc, .card, section");
    if (cardTerdekat && cardTerdekat !== panelCard && !cardTerdekat.contains(daftarPtEl) && !cardTerdekat.contains(daftarLokerEl)) {
        return cardTerdekat;
    }

    return null;
}

function cariWadahHeaderKelolaPt(panelCard, ptContainer, ptToolbar, ptEditorBox) {
    const candidates = document.querySelectorAll(".brutal-card, .sub-header-desc, .card, section, div");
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

    const candidates = document.querySelectorAll("button, a, div");
    for (const node of candidates) {
        if (node === containerLoker || node.contains(containerLoker)) continue;
        const txt = (node.textContent || "").trim().toLowerCase();
        if (txt.includes("bersihkan loker kedaluwarsa") || txt.includes("bersihkan kedaluwarsa")) {
            return node.closest("button, a, .brutal-card, .card") || node;
        }
    }
    return null;
}

function terapkanVisibilitasBagianAdmin() {
    pastikanHeaderPanelAdmin();

    const panelCard = cariKartuPanelAdmin();
    const lokerContainer = document.getElementById("adminDaftarLokerContainer");
    const lokerSearchBar = document.getElementById("adminLokerSearchWrap");
    const lokerEditorBox = document.getElementById("adminLokerInlineEditor");
    const ptContainer = document.getElementById("adminDaftarPtContainer");
    const ptToolbar = document.getElementById("adminPtToolbar");
    const ptEditorBox = document.getElementById("adminPtInlineEditor");
    const ptHeaderCard = cariWadahHeaderKelolaPt(panelCard, ptContainer, ptToolbar, ptEditorBox);
    const formTambahLoker = cariWadahFormTambahLoker(panelCard, lokerContainer, ptContainer);
    const bersihkanEl = cariElemenBersihkanKedaluwarsa(lokerContainer);

    if (formTambahLoker) formTambahLoker.classList.add("hidden");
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
        resetFormAdmin();
    }
    terapkanVisibilitasBagianAdmin();
}

// LOGIN ADMIN MULTI-METODE (GOOGLE SIGN-IN & EMAIL/PASSWORD)
function bukaLoginAdmin() {
    const { auth } = pastikanFirebaseSiap();
    if (!auth) {
        tampilkanNotifToast("Konfigurasi Firebase belum dimuat. Muat ulang halaman.");
        return;
    }

    bukaCustomPopup({
        judul: "Login Admin Loker Baraya",
        isiHTML: `
            <div style="text-align: left; display: flex; flex-direction: column; gap: 10px; margin-top: 4px;">
                <button type="button" id="btnLoginGoogleAdmin" class="btn-simpan-profil" style="background: #1d4ed8; margin-top: 0; display: flex; align-items: center; justify-content: center; gap: 8px;">
                    Masuk Cepat dengan Google
                </button>
                <div style="text-align: center; font-size: 11px; font-weight: 800; color: var(--text-muted); margin: 2px 0;">— ATAU PAKAI EMAIL & PASSWORD —</div>
                <div>
                    <label style="font-size: 11px; font-weight: 800; display: block; margin-bottom: 4px;">Email Admin</label>
                    <input type="email" id="loginAdminEmail" class="search-input" style="padding-left: 12px;" placeholder="admin@lokerbaraya.com">
                </div>
                <div>
                    <label style="font-size: 11px; font-weight: 800; display: block; margin-bottom: 4px;">Password</label>
                    <input type="password" id="loginAdminPass" class="search-input" style="padding-left: 12px;" placeholder="Masukkan password admin">
                </div>
                <div id="loginAdminError" style="font-size: 11px; color: #ef4444; font-weight: 700; display: none; word-break: break-word;"></div>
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
                tampilkanNotifToast("Login Admin berhasil!");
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
                    tutupCustomPopup();
                    tampilkanNotifToast(`Login Google berhasil (${escapeHTML(result.user?.email || "")})!`);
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
        await signOut(activeAuth);
        localStorage.removeItem('loker_admin_session');
        tampilkanNotifToast("Berhasil keluar dari mode Admin.");
        if (typeof gantiTabNavigasi === "function") gantiTabNavigasi("home");
    } catch (error) {
        tampilkanNotifToast("Gagal keluar: " + error.message);
    }
}

async function muatDropdownPtAdmin() {
    const select = document.getElementById("adminPilihanPt");
    if (!select) return;

    select.innerHTML = '<option value="">-- Buat Perusahaan Baru / Manual --</option>';
    window.dataProfilPT.forEach(pt => {
        const opt = document.createElement("option");
        opt.value = pt.nama;
        opt.innerText = pt.nama;
        select.appendChild(opt);
    });
}

function pilihPtDariDropdown(namaPt) {
    if (!namaPt) return;
    const pt = window.dataProfilPT.find(p => p.nama.toLowerCase() === namaPt.toLowerCase());
    if (pt) {
        document.getElementById("adminPerusahaan").value = pt.nama;
        document.getElementById("adminLogoText").value = pt.logo || pt.nama.substring(0, 2).toUpperCase();
        document.getElementById("adminLogoData").value = pt.logoImg || "";
        document.getElementById("adminWilayah").value = pt.alamat || "";
        document.getElementById("adminMaps").value = pt.maps || "";
        document.getElementById("adminEmail").value = pt.email || "";
        document.getElementById("adminWa").value = pt.wa || "";
        document.getElementById("adminWebsite").value = pt.website || "";
        document.getElementById("adminCheckVerified").checked = pt.verified === true;
    }
}

function prosesUploadLogoPt(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        event.target.value = "";
        tampilkanNotifToast("File harus berupa gambar (JPG, PNG, atau WEBP).");
        return;
    }

    if (file.size > MAKS_UKURAN_LOGO_BYTES) {
        event.target.value = "";
        tampilkanNotifToast("Ukuran logo maksimal 400 KB agar database tetap ringan.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        const logoInput = document.getElementById("adminLogoData");
        if (logoInput && typeof e.target?.result === "string") {
            logoInput.value = e.target.result;
            tampilkanNotifToast("Logo PT berhasil diunggah!");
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
}

async function simpanLowonganAdmin() {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const editId = document.getElementById("adminEditId").value.trim();
    const perusahaan = document.getElementById("adminPerusahaan").value.trim();
    const logoText = document.getElementById("adminLogoText").value.trim() || perusahaan.substring(0, 2).toUpperCase();
    const logoImg = document.getElementById("adminLogoData").value.trim();
    const posisi = document.getElementById("adminPosisi").value.trim();
    const wilayah = document.getElementById("adminWilayah").value.trim();
    const maps = document.getElementById("adminMaps").value.trim();
    const jenisKerja = document.getElementById("adminJenisKerja").value;
    const pref = document.getElementById("adminPrefKerja")?.value || "WFO";
    const deadline = document.getElementById("adminDeadline").value;

    let pendidikan = document.getElementById("adminPendidikanSelect").value;
    if (pendidikan === "Lainnya") {
        pendidikan = document.getElementById("adminPendidikanManual").value.trim() || "Lainnya";
    }

    let kategori = document.getElementById("adminKategoriSelect").value;
    if (kategori === "Lainnya") {
        kategori = document.getElementById("adminKategoriManual").value.trim() || "Umum";
    }

    const syaratRaw = document.getElementById("adminSyarat").value.trim();
    const deskripsi = document.getElementById("adminDeskripsi").value.trim();
    const benefit = document.getElementById("adminBenefit").value.trim();
    const email = document.getElementById("adminEmail").value.trim();
    const subjekEmail = document.getElementById("adminSubjekEmail").value.trim();
    const wa = document.getElementById("adminWa").value.trim();
    const website = document.getElementById("adminWebsite").value.trim();

    const buka = document.getElementById("adminCheckBuka").checked;
    const isPin = document.getElementById("adminCheckPin").checked;
    const verified = document.getElementById("adminCheckVerified").checked;

    if (!perusahaan || !posisi || !wilayah) {
        bukaCustomPopup({
            judul: "Data Belum Lengkap",
            tipe: "danger",
            isiHTML: "Nama Perusahaan, Posisi Pekerjaan, dan Lokasi wajib diisi sebelum mempublikasikan lowongan.",
            tombolBatal: "",
            tombolOk: "Mengerti",
            kelasTombolOk: "btn-popup-confirm"
        });
        return;
    }

    try {
        const ptExist = window.dataProfilPT.find(p => p.nama.toLowerCase() === perusahaan.toLowerCase());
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

        const syaratArray = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(s => s) : ["Disiplin", "Bertanggung jawab"];
        const existingItem = editId ? window.dataLoker.find(l => String(l.id) === editId) : null;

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
            deadline: deadline || "2026-12-31",
            syarat: syaratArray,
            deskripsi,
            benefit,
            email,
            subjekEmail,
            wa,
            website,
            totalKlikLamar: existingItem?.totalKlikLamar || 0,
            klikWa: existingItem?.klikWa || 0,
            klikEmail: existingItem?.klikEmail || 0,
            klikWeb: existingItem?.klikWeb || 0,
            createdAt: existingItem?.createdAt || Date.now()
        };

        let savedId = editId;
        if (editId) {
            await updateDoc(doc(db, "loker", editId), lokerData);
        } else {
            const docRef = await addDoc(collection(db, "loker"), lokerData);
            savedId = docRef.id;
        }

        resetFormAdmin();

        const dataDenganId = { ...lokerData, id: savedId };
        salinFormatShareAdmin('wa', dataDenganId, true);
    } catch (error) {
        console.error("Firestore Error:", error);
        tampilkanNotifToast("Gagal menyimpan ke Firestore: " + error.message);
    }
}

function resetFormAdmin() {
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

    if (document.getElementById("adminCheckBuka")) document.getElementById("adminCheckBuka").checked = true;
    if (document.getElementById("adminCheckPin")) document.getElementById("adminCheckPin").checked = false;
    if (document.getElementById("adminCheckVerified")) document.getElementById("adminCheckVerified").checked = false;

    if (document.getElementById("adminBtnSubmit")) document.getElementById("adminBtnSubmit").innerText = '+ Publikasikan';
    document.getElementById("adminBtnCancel")?.classList.add("hidden");
    if (document.getElementById("adminPanelSubtitle")) document.getElementById("adminPanelSubtitle").innerText = "Tambah lowongan pekerjaan baru secara instan.";
}

function isiFormDariItem(item, isDuplikat = false) {
    modeKelolaAdmin = "tambah";
    terapkanVisibilitasBagianAdmin();

    document.getElementById("adminEditId").value = isDuplikat ? "" : String(item.id);
    document.getElementById("adminPilihanPt").value = item.perusahaan;
    document.getElementById("adminPerusahaan").value = item.perusahaan || "";

    const pt = window.ambilProfilPT(item.perusahaan);
    document.getElementById("adminLogoText").value = pt.logo || "";
    document.getElementById("adminLogoData").value = pt.logoImg || "";

    document.getElementById("adminPosisi").value = isDuplikat ? `${item.posisi} (Baru)` : (item.posisi || "");
    document.getElementById("adminWilayah").value = item.wilayah || "";
    document.getElementById("adminMaps").value = item.maps || "";
    document.getElementById("adminJenisKerja").value = item.jenisKerja || "Full Time";
    if (document.getElementById("adminPrefKerja")) document.getElementById("adminPrefKerja").value = item.pref || "WFO";
    document.getElementById("adminDeadline").value = item.deadline || "";

    const selectPend = document.getElementById("adminPendidikanSelect");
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

    const selectKat = document.getElementById("adminKategoriSelect");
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

    document.getElementById("adminSyarat").value = Array.isArray(item.syarat) ? item.syarat.join('\n') : item.syarat || "";
    document.getElementById("adminDeskripsi").value = item.deskripsi || "";
    document.getElementById("adminBenefit").value = item.benefit || "";
    document.getElementById("adminEmail").value = item.email || "";
    document.getElementById("adminSubjekEmail").value = item.subjekEmail || "";
    document.getElementById("adminWa").value = item.wa || "";
    document.getElementById("adminWebsite").value = item.website || "";

    document.getElementById("adminCheckBuka").checked = isDuplikat ? true : (item.buka !== false);
    document.getElementById("adminCheckPin").checked = item.isPin === true;
    document.getElementById("adminCheckVerified").checked = item.verified === true;

    if (isDuplikat) {
        document.getElementById("adminBtnSubmit").innerText = '+ Publikasikan Duplikat';
        document.getElementById("adminBtnCancel")?.classList.remove("hidden");
        document.getElementById("adminPanelSubtitle").innerText = `Duplikat Postingan dari: ${item.perusahaan}`;
        tampilkanNotifToast("Data disalin ke form! Silakan sesuaikan lalu Publikasikan.");
    } else {
        document.getElementById("adminBtnSubmit").innerText = 'Simpan Perubahan';
        document.getElementById("adminBtnCancel")?.classList.remove("hidden");
        document.getElementById("adminPanelSubtitle").innerText = `Edit Postingan: ${item.posisi}`;
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// =========================================
// EDITOR POSTINGAN LOKER INLINE DI DALAM KELOLA LOKER (BUKAN POPUP)
// =========================================
function tutupEditorLokerInline() {
    lokerSedangDiedit = null;
    const editorEl = document.getElementById("adminLokerInlineEditor");
    if (editorEl) editorEl.classList.add("hidden");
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

    editorEl.classList.remove("hidden");
    editorEl.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid var(--border-color);">
            <div style="font-size: 13px; font-weight: 800; color: var(--color-primary);">Edit Postingan: ${escapeHTML(item.posisi || "")}</div>
            <button type="button" onclick="tutupEditorLokerInline()" class="btn-mini-admin admin-btn-compact" style="background: #64748b;">Tutup</button>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Posisi Pekerjaan</label>
                <input type="text" id="editLokerPosisi" class="search-input admin-compact-search" value="${escapeHTML(item.posisi || '')}">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Nama Perusahaan</label>
                    <input type="text" id="editLokerPerusahaan" class="search-input admin-compact-search" value="${escapeHTML(item.perusahaan || '')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Lokasi / Wilayah</label>
                    <input type="text" id="editLokerWilayah" class="search-input admin-compact-search" value="${escapeHTML(item.wilayah || '')}">
                </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Tipe Kerja</label>
                    <select id="editLokerJenisKerja" class="search-input admin-compact-search" style="padding-left: 8px;">
                        <option value="Full Time" ${jenisKerjaVal === 'Full Time' ? 'selected' : ''}>Full Time</option>
                        <option value="Part Time" ${jenisKerjaVal === 'Part Time' ? 'selected' : ''}>Part Time</option>
                        <option value="Kontrak" ${jenisKerjaVal === 'Kontrak' ? 'selected' : ''}>Kontrak</option>
                        <option value="Magang" ${jenisKerjaVal === 'Magang' ? 'selected' : ''}>Magang</option>
                        <option value="Freelance" ${jenisKerjaVal === 'Freelance' ? 'selected' : ''}>Freelance</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Sistem Kerja</label>
                    <select id="editLokerPref" class="search-input admin-compact-search" style="padding-left: 8px;">
                        <option value="WFO" ${prefVal === 'WFO' ? 'selected' : ''}>WFO</option>
                        <option value="WFH" ${prefVal === 'WFH' ? 'selected' : ''}>WFH</option>
                        <option value="Hybrid" ${prefVal === 'Hybrid' ? 'selected' : ''}>Hybrid</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Batas (Exp)</label>
                    <input type="date" id="editLokerDeadline" class="search-input admin-compact-search" style="padding-left: 8px;" value="${escapeHTML(item.deadline || '')}">
                </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Pendidikan</label>
                    <input type="text" id="editLokerPendidikan" class="search-input admin-compact-search" value="${escapeHTML(item.pendidikan || 'SMA/SMK Sederajat')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Kategori</label>
                    <input type="text" id="editLokerKategori" class="search-input admin-compact-search" value="${escapeHTML(item.kategori || 'Umum')}">
                </div>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Kualifikasi / Syarat (1 baris = 1 poin)</label>
                <textarea id="editLokerSyarat" class="search-input admin-compact-search" style="height: 68px; resize: vertical;">${escapeHTML(syaratText)}</textarea>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Deskripsi Pekerjaan</label>
                <textarea id="editLokerDeskripsi" class="search-input admin-compact-search" style="height: 58px; resize: vertical;">${escapeHTML(item.deskripsi || '')}</textarea>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Benefit</label>
                <input type="text" id="editLokerBenefit" class="search-input admin-compact-search" value="${escapeHTML(item.benefit || '')}">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Email HRD</label>
                    <input type="email" id="editLokerEmail" class="search-input admin-compact-search" value="${escapeHTML(item.email || '')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">WhatsApp HRD</label>
                    <input type="text" id="editLokerWa" class="search-input admin-compact-search" value="${escapeHTML(item.wa || '')}">
                </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Subjek Email</label>
                    <input type="text" id="editLokerSubjekEmail" class="search-input admin-compact-search" value="${escapeHTML(item.subjekEmail || '')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Link Website / Lamar</label>
                    <input type="text" id="editLokerWebsite" class="search-input admin-compact-search" value="${escapeHTML(item.website || '')}">
                </div>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 12px; padding-top: 2px;">
                <label style="font-size: 11px; font-weight: 800; display: flex; align-items: center; gap: 5px; cursor: pointer;">
                    <input type="checkbox" id="editLokerBuka" ${item.buka !== false ? 'checked' : ''} style="width: 14px; height: 14px;"> Lowongan Buka
                </label>
                <label style="font-size: 11px; font-weight: 800; display: flex; align-items: center; gap: 5px; cursor: pointer;">
                    <input type="checkbox" id="editLokerPin" ${item.isPin ? 'checked' : ''} style="width: 14px; height: 14px;"> Pin Atas
                </label>
                <label style="font-size: 11px; font-weight: 800; display: flex; align-items: center; gap: 5px; cursor: pointer;">
                    <input type="checkbox" id="editLokerVerified" ${item.verified ? 'checked' : ''} style="width: 14px; height: 14px;"> Verified
                </label>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px;">
                <button type="button" onclick="tutupEditorLokerInline()" class="btn-reset-filter">Batal</button>
                <button type="button" onclick="simpanEditLokerInline()" class="btn-apply-filter">Simpan Perubahan Loker</button>
            </div>
        </div>
    `;
}

function editLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;

    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (!item) return;

    modeKelolaAdmin = "loker";
    lokerSedangDiedit = { ...item };
    renderAdminDaftarLoker();
    terapkanVisibilitasBagianAdmin();

    const editorEl = document.getElementById("adminLokerInlineEditor");
    if (editorEl) {
        editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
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
        tampilkanNotifToast("Posisi, Perusahaan, dan Wilayah tidak boleh kosong.");
        return;
    }

    const syaratRaw = document.getElementById("editLokerSyarat")?.value.trim() || "";
    const syaratArray = syaratRaw
        ? syaratRaw.split('\n').map(s => s.trim()).filter(Boolean)
        : (Array.isArray(item.syarat) && item.syarat.length > 0 ? item.syarat : ["Disiplin", "Bertanggung jawab"]);

    const updatedData = {
        posisi,
        perusahaan,
        wilayah,
        jenisKerja: document.getElementById("editLokerJenisKerja")?.value || "Full Time",
        pref: document.getElementById("editLokerPref")?.value || "WFO",
        deadline: document.getElementById("editLokerDeadline")?.value || item.deadline || "2026-12-31",
        pendidikan: document.getElementById("editLokerPendidikan")?.value.trim() || "SMA/SMK Sederajat",
        kategori: document.getElementById("editLokerKategori")?.value.trim() || "Umum",
        syarat: syaratArray,
        deskripsi: document.getElementById("editLokerDeskripsi")?.value.trim() || "",
        benefit: document.getElementById("editLokerBenefit")?.value.trim() || "",
        email: document.getElementById("editLokerEmail")?.value.trim() || "",
        wa: document.getElementById("editLokerWa")?.value.trim() || "",
        subjekEmail: document.getElementById("editLokerSubjekEmail")?.value.trim() || "",
        website: document.getElementById("editLokerWebsite")?.value.trim() || "",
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
                createdAt: item.createdAt || Date.now()
            });
        }
        lokerSedangDiedit = null;
        tutupEditorLokerInline();
        renderAdminDaftarLoker();
        tampilkanNotifToast("Postingan lowongan berhasil diperbarui!");
    } catch (err) {
        tampilkanNotifToast("Gagal menyimpan perubahan loker: " + err.message);
    }
}

function duplikatLowongan(id) {
    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (item) isiFormDariItem(item, true);
}

// TOMBOL BUKA LAGI (OTOMATIS PERPANJANG DEADLINE +7 HARI)
async function toggleStatusBukaLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (!item || !item.id) return;

    const sedangTutup = cekStatusKedaluwarsaAdmin(item);
    const today = new Date().toISOString().split('T')[0];

    try {
        if (sedangTutup) {
            const deadlineBaru = (!item.deadline || item.deadline <= today)
                ? hitungTanggalTambahHari(7)
                : item.deadline;

            await updateDoc(doc(db, "loker", String(item.id)), {
                buka: true,
                deadline: deadlineBaru,
                waktu: "Diperbarui hari ini",
                isNew: true
            });
            tampilkanNotifToast(`Loker dibuka kembali! Deadline diperpanjang s/d ${deadlineBaru}.`);
        } else {
            await updateDoc(doc(db, "loker", String(item.id)), {
                buka: false
            });
            tampilkanNotifToast("Lowongan ditandai Ditutup.");
        }
    } catch (err) {
        tampilkanNotifToast("Gagal ubah status: " + err.message);
    }
}

// PEMBERSIHAN LOKER KEDALUWARSA + POPUP KONFIRMASI HAPUS
function konfirmasiBersihkanLokerKedaluwarsa() {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const daftarKedaluwarsa = window.dataLoker.filter(item => cekStatusKedaluwarsaAdmin(item));

    if (daftarKedaluwarsa.length === 0) {
        tampilkanNotifToast("Tidak ada loker kedaluwarsa atau ditutup saat ini.");
        return;
    }

    const previewHTML = daftarKedaluwarsa.map(item => `
        <div class="expired-preview-item">
            <div style="min-width: 0; flex: 1;">
                <div class="expired-preview-title">${escapeHTML(item.posisi || "")}</div>
                <div class="expired-preview-sub">${escapeHTML(item.perusahaan || "")} &bull; Batas: ${escapeHTML(item.deadline || 'Ditutup manual')}</div>
            </div>
            <span class="badge-closed" style="flex-shrink: 0;">Kedaluwarsa</span>
        </div>
    `).join('');

    bukaCustomPopup({
        judul: "Konfirmasi Hapus Massal",
        tipe: "danger",
        isiHTML: `
            <div class="confirm-delete-box">
                <div class="confirm-delete-icon">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </div>
                <div class="confirm-delete-count">${daftarKedaluwarsa.length} Lowongan Kedaluwarsa</div>
                <div class="confirm-delete-desc">
                    Tindakan ini akan menghapus seluruh lowongan yang sudah lewat batas lamaran atau ditutup secara permanen dari database.
                </div>
                <div class="expired-preview-list">
                    ${previewHTML}
                </div>
            </div>
        `,
        tombolBatal: "Batal",
        tombolOk: `Ya, Hapus (${daftarKedaluwarsa.length})`,
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            try {
                const batch = writeBatch(db);
                daftarKedaluwarsa.forEach(item => {
                    if (item.id) {
                        batch.delete(doc(db, "loker", String(item.id)));
                    }
                });
                await batch.commit();
                tampilkanNotifToast(`${daftarKedaluwarsa.length} loker kedaluwarsa berhasil dihapus!`);
                return true;
            } catch (err) {
                tampilkanNotifToast("Gagal membersihkan loker: " + err.message);
                return false;
            }
        }
    });
}

async function hapusLowongan(id) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const target = window.dataLoker.find(item => String(item.id) === String(id));
    const namaPosisi = escapeHTML(target ? target.posisi : "lowongan ini");

    bukaCustomPopup({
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
                    tampilkanNotifToast("Lowongan berhasil dihapus.");
                    return true;
                } catch (err) {
                    tampilkanNotifToast("Gagal menghapus: " + err.message);
                    return false;
                }
            }
            return false;
        }
    });
}

// =========================================
// KELOLA, EDIT INLINE (BUKAN POPUP) & HAPUS PROFIL PERUSAHAAN (PT)
// =========================================
let adminPtSearchKeyword = "";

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
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid var(--border-color);">
            <div style="font-size: 13px; font-weight: 800; color: var(--color-primary);">Edit Profil PT: ${escapeHTML(pt.nama || "")}</div>
            <button type="button" onclick="tutupEditorPtInline()" class="btn-mini-admin admin-btn-compact" style="background: #64748b;">Tutup</button>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Nama Perusahaan</label>
                <input type="text" id="editPtNama" class="search-input admin-compact-search" value="${escapeHTML(pt.nama || '')}">
            </div>
            <div style="display: grid; grid-template-columns: 84px 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Inisial</label>
                    <input type="text" id="editPtLogoText" class="search-input admin-compact-search" style="text-align: center;" value="${escapeHTML(pt.logo || '')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Ganti Logo (Maks. 400 KB)</label>
                    <input type="file" id="editPtLogoFile" accept="image/*" class="search-input admin-compact-search" style="padding: 5px;">
                </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Sektor Industri</label>
                    <input type="text" id="editPtIndustri" class="search-input admin-compact-search" value="${escapeHTML(pt.industri || 'Manufaktur')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Jumlah Pegawai</label>
                    <input type="text" id="editPtPegawai" class="search-input admin-compact-search" value="${escapeHTML(pt.jumlahPegawai || '10 - 50 pegawai')}">
                </div>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Tentang / Profil Perusahaan</label>
                <textarea id="editPtProfil" class="search-input admin-compact-search" style="height: 64px; resize: vertical;">${escapeHTML(pt.profilPt || '')}</textarea>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Alamat Lengkap</label>
                <input type="text" id="editPtAlamat" class="search-input admin-compact-search" value="${escapeHTML(pt.alamat || '')}">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Email HRD</label>
                    <input type="email" id="editPtEmail" class="search-input admin-compact-search" value="${escapeHTML(pt.email || '')}">
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">WhatsApp HRD</label>
                    <input type="text" id="editPtWa" class="search-input admin-compact-search" value="${escapeHTML(pt.wa || '')}">
                </div>
            </div>
            <div>
                <label style="font-size: 10px; font-weight: 800; display: block; margin-bottom: 3px;">Website Resmi</label>
                <input type="text" id="editPtWebsite" class="search-input admin-compact-search" value="${escapeHTML(pt.website || '')}">
            </div>
            <label style="font-size: 11px; font-weight: 800; display: flex; align-items: center; gap: 6px; cursor: pointer;">
                <input type="checkbox" id="editPtVerified" ${pt.verified ? 'checked' : ''} style="width: 15px; height: 15px;"> Centang Biru (Verified PT)
            </label>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px;">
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

    const pt = window.dataProfilPT.find(p => (id && String(p.id) === String(id)) || p.nama.toLowerCase() === String(namaPt || "").toLowerCase());
    if (!pt) return;

    modeKelolaAdmin = "pt";
    ptSedangDiedit = { ...pt };
    renderAdminDaftarPT();
    terapkanVisibilitasBagianAdmin();

    const editorEl = document.getElementById("adminPtInlineEditor");
    if (editorEl) {
        editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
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
            tampilkanNotifToast("File logo harus berupa gambar.");
            return;
        }
        if (file.size > MAKS_UKURAN_LOGO_BYTES) {
            tampilkanNotifToast("Ukuran logo maksimal 400 KB.");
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
        tampilkanNotifToast("Profil perusahaan berhasil diperbarui!");
    } catch (err) {
        tampilkanNotifToast("Gagal menyimpan profil PT: " + err.message);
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

    const totalPt = Array.isArray(window.dataProfilPT) ? window.dataProfilPT.length : 0;
    ptToolbar.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center;">
            <input type="text" id="adminFilterPtInput" class="search-input admin-compact-search" placeholder="Cari PT (${totalPt} terdaftar)..." value="${escapeHTML(adminPtSearchKeyword)}">
            <button type="button" onclick="pilihModeKelolaAdmin('tambah')" class="btn-mini-admin admin-btn-compact" style="background: var(--color-primary); padding: 9px 10px;">+ Tambah Loker</button>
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

    if (!window.dataProfilPT || window.dataProfilPT.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.25rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Belum ada data perusahaan terdaftar.</div>`;
        terapkanVisibilitasBagianAdmin();
        return;
    }

    const filteredPt = window.dataProfilPT.filter(pt => {
        if (!adminPtSearchKeyword.trim()) return true;
        const kw = adminPtSearchKeyword.toLowerCase();
        return (pt.nama || "").toLowerCase().includes(kw) ||
               (pt.industri || "").toLowerCase().includes(kw) ||
               (pt.alamat || "").toLowerCase().includes(kw);
    });

    if (filteredPt.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.25rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Tidak ada PT sesuai pencarian.</div>`;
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

        const logoContent = pt.logoImg
            ? `<img src="${escapeHTML(pt.logoImg)}" alt="${namaAman}">`
            : inisialAman;
        const verifiedBadge = pt.verified ? `<span class="verified-badge">✔</span>` : '';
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

    bukaCustomPopup({
        judul: "Hapus Profil Perusahaan",
        tipe: "danger",
        isiHTML: `Hapus data perusahaan <strong>${escapeHTML(namaPt || "")}</strong> dari direktori?`,
        tombolBatal: "Batal",
        tombolOk: "Ya, Hapus",
        kelasTombolOk: "btn-popup-danger",
        onConfirm: async () => {
            try {
                await deleteDoc(doc(db, "profilPT", String(id)));
                if (ptSedangDiedit && String(ptSedangDiedit.id) === String(id)) {
                    tutupEditorPtInline();
                }
                tampilkanNotifToast("Profil perusahaan berhasil dihapus.");
                return true;
            } catch (err) {
                tampilkanNotifToast("Gagal menghapus PT: " + err.message);
                return false;
            }
        }
    });
}

// FITUR SALIN FORMAT SHARE GRUP WA & TIKTOK/IG SEKALI KLIK
function salinFormatShareAdmin(platform, itemObj = null, dariPublikasi = false) {
    let data = itemObj;
    if (!data) {
        const perusahaan = document.getElementById("adminPerusahaan").value.trim() || "Perusahaan Mitra";
        const posisi = document.getElementById("adminPosisi").value.trim() || "Posisi Terbuka";
        const wilayah = document.getElementById("adminWilayah").value.trim() || "Bandung Raya";
        const jenisKerja = document.getElementById("adminJenisKerja").value || "Full Time";
        const deadline = document.getElementById("adminDeadline").value || "Secepatnya";
        let pendidikan = document.getElementById("adminPendidikanSelect").value;
        if (pendidikan === "Lainnya") pendidikan = document.getElementById("adminPendidikanManual").value.trim() || "Semua Jurusan";
        const syaratRaw = document.getElementById("adminSyarat").value.trim();
        const syaratList = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(s => s) : ["Disiplin & Bertanggung jawab"];
        const email = document.getElementById("adminEmail").value.trim();
        const wa = document.getElementById("adminWa").value.trim();
        const editId = document.getElementById("adminEditId").value;
        data = { id: editId || "", perusahaan, posisi, wilayah, jenisKerja, pendidikan, deadline, syarat: syaratList, email, wa };
    }

    const urlObj = new URL(window.location.href);
    urlObj.hash = '';
    if (data.id) {
        urlObj.searchParams.set('id', String(data.id));
    } else {
        urlObj.searchParams.delete('id');
    }
    const linkPortal = urlObj.toString();

    let teksFinal = "";
    if (platform === 'wa') {
        teksFinal = `Informasi Lowongan Kerja 💼✨\n\n🏢 Perusahaan : ${data.perusahaan}\n👷‍♂️ Posisi : ${data.posisi}\n🎓 Pendidikan : ${data.pendidikan}\n\n💥 Kesempatan kerja untuk kamu yang ingin langsung kerja tanpa ribet!\n\n👉 Daftar sekarang sebelum kuota penuh\n${linkPortal}`;
    } else {
        teksFinal = `INFO LOKER TERUPDATE BANDUNG RAYA & CIMAHI!\n\n${data.perusahaan} lagi buka lowongan posisi ${data.posisi} (${data.pendidikan}) penempatan ${data.wilayah}.\n\nCek syarat lengkap & langsung kirim lamaran 1-klik lewat link di bio @loker.baraya!\n\n#lokerbandung #lokercimahi #lokerkbb #lokerbandungraya #lokerbaraya #infoloker #lokerpabrik #lokersma #lokersmk`;
    }

    const judulPopup = dariPublikasi
        ? "Dipublikasikan! Salin Format Share WA"
        : (platform === 'wa' ? "Format Share Grup WA" : "Caption TikTok / IG");

    if (navigator.clipboard) {
        navigator.clipboard.writeText(teksFinal).then(() => {
            tampilkanNotifToast(
                dariPublikasi
                    ? "Lowongan terbit & format share WA (+ link postingan) otomatis disalin!"
                    : (platform === 'wa' ? "Format Share Grup WA disalin!" : "Caption TikTok/IG disalin!")
            );
        }).catch(() => {
            bukaCustomPopup({
                judul: judulPopup,
                isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${escapeHTML(teksFinal)}</textarea>`,
                tombolBatal: "",
                tombolOk: "Tutup"
            });
        });
    } else {
        bukaCustomPopup({
            judul: judulPopup,
            isiHTML: `<textarea class="custom-popup-textarea" readonly onclick="this.select()">${escapeHTML(teksFinal)}</textarea>`,
            tombolBatal: "",
            tombolOk: "Tutup"
        });
    }
}

// FITUR BACKUP & RESTORE DATABASE JSON
function exportDatabaseJSON() {
    const payload = {
        exportedAt: new Date().toISOString(),
        app: "LokerBaraya",
        dataProfilPT: window.dataProfilPT,
        dataLoker: window.dataLoker,
        daftarGrupWA: window.daftarGrupWA
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const tgl = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Backup_LokerBaraya_${tgl}.json`;
    a.click();
    URL.revokeObjectURL(url);
    tampilkanNotifToast("Backup JSON berhasil diunduh!");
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

    bukaCustomPopup({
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
                            const ptExist = window.dataProfilPT.find(p => p.nama.toLowerCase() === String(pt.nama || "").toLowerCase());
                            if (ptExist && ptExist.id) {
                                await updateDoc(doc(db, "profilPT", String(ptExist.id)), ptData);
                            } else {
                                await addDoc(collection(db, "profilPT"), ptData);
                            }
                        }

                        for (const loker of parsed.dataLoker) {
                            const lokerData = { ...loker };
                            delete lokerData.id;
                            lokerData.createdAt = lokerData.createdAt || Date.now();
                            await addDoc(collection(db, "loker"), lokerData);
                        }

                        if (Array.isArray(parsed.daftarGrupWA)) {
                            for (const grup of parsed.daftarGrupWA) {
                                await addDoc(collection(db, "waGroups"), {
                                    nama: grup.nama,
                                    link: grup.link
                                });
                            }
                        }

                        tampilkanNotifToast("Database berhasil dipulihkan ke Firestore!");
                    } else {
                        tampilkanNotifToast("Format file JSON tidak valid!");
                    }
                } catch (err) {
                    console.error(err);
                    tampilkanNotifToast("Gagal membaca atau mengunggah file JSON.");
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
// DAFTAR LOKER ADMIN + PENCARIAN
// =========================================
let adminSearchKeyword = "";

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

    searchWrap.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center;">
            <input type="text" id="adminFilterLokerInput" class="search-input admin-compact-search" placeholder="Cari loker (posisi / PT / wilayah)..." value="${escapeHTML(adminSearchKeyword)}">
            <button type="button" onclick="pilihModeKelolaAdmin('tambah')" class="btn-mini-admin admin-btn-compact" style="background: var(--color-primary); padding: 9px 10px;">+ Tambah Loker</button>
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

    const filteredLoker = window.dataLoker.filter(item => {
        if (!adminSearchKeyword.trim()) return true;
        const kw = adminSearchKeyword.toLowerCase();
        return (item.posisi || "").toLowerCase().includes(kw) ||
               (item.perusahaan || "").toLowerCase().includes(kw) ||
               (item.wilayah || "").toLowerCase().includes(kw);
    });

    if (filteredLoker.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.25rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Belum ada lowongan sesuai pencarian.</div>`;
        terapkanVisibilitasBagianAdmin();
        return;
    }

    filteredLoker.forEach(item => {
        const isClosed = cekStatusKedaluwarsaAdmin(item);
        const statusLabel = isClosed
            ? `<span class="badge-closed">Tutup</span>`
            : `<span class="badge-applied">Buka</span>`;

        const totalKlik = Number(item.totalKlikLamar) || 0;
        const klikWa = Number(item.klikWa) || 0;
        const klikEmail = Number(item.klikEmail) || 0;
        const klikWeb = Number(item.klikWeb) || 0;

        const idJs = escapeJsArg(item.id || "");
        const posisiAman = escapeHTML(item.posisi || "");
        const perusahaanAman = escapeHTML(item.perusahaan || "");
        const wilayahAman = escapeHTML(item.wilayah || "");
        const jenisKerjaAman = escapeHTML(item.jenisKerja || "Full Time");
        const prefAman = escapeHTML(item.pref || "WFO");
        const deadlineAman = escapeHTML(item.deadline || "-");

        const card = document.createElement("div");
        card.className = `loker-card admin-loker-card ${isClosed ? 'closed' : ''}`;
        card.innerHTML = `
            <div class="admin-loker-head">
                <div class="admin-loker-main">
                    <div class="admin-loker-tags">
                        ${statusLabel}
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
                <span class="admin-loker-exp">Exp: ${deadlineAman}</span>
            </div>

            <div class="admin-loker-stats">
                <span class="admin-loker-stats-total">Klik Lamar: ${totalKlik}x</span>
                <span class="admin-loker-stats-detail">WA:${klikWa} &bull; Em:${klikEmail} &bull; Web:${klikWeb}</span>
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
    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (item) salinFormatShareAdmin(platform, item, false);
}

function unduhPosterById(id, rasio = "1:1") {
    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (!item) return;
    const pt = window.ambilProfilPT(item.perusahaan);
    const payload = {
        ...item,
        logoText: pt.logo || item.perusahaan.substring(0, 2).toUpperCase(),
        logoImg: pt.logoImg || ""
    };
    if (rasio === "9:16") {
        buatDanUnduhPoster9x16(payload);
    } else if (rasio === "3:4" || rasio === "4:3") {
        buatDanUnduhPoster3x4(payload);
    } else {
        buatDanUnduhPosterCanvas(payload);
    }
}

function unduhPosterDariAdmin(rasio = "1:1") {
    const perusahaan = document.getElementById("adminPerusahaan").value.trim() || "Perusahaan Mitra";
    const logoText = document.getElementById("adminLogoText").value.trim() || perusahaan.substring(0, 2).toUpperCase();
    const logoImg = document.getElementById("adminLogoData").value.trim();
    const posisi = document.getElementById("adminPosisi").value.trim() || "Posisi Pekerjaan";
    const wilayah = document.getElementById("adminWilayah").value.trim() || "Bandung Raya";
    const jenisKerja = document.getElementById("adminJenisKerja").value || "Full Time";
    const pref = document.getElementById("adminPrefKerja")?.value || "WFO";
    const deadline = document.getElementById("adminDeadline").value || "Secepatnya";
    const email = document.getElementById("adminEmail").value.trim();
    const wa = document.getElementById("adminWa").value.trim();

    let pendidikan = document.getElementById("adminPendidikanSelect").value;
    if (pendidikan === "Lainnya") {
        pendidikan = document.getElementById("adminPendidikanManual").value.trim() || "SMA/SMK Sederajat";
    }

    const syaratRaw = document.getElementById("adminSyarat").value.trim();
    const syaratList = syaratRaw ? syaratRaw.split('\n').map(s => s.trim()).filter(s => s) : ["Disiplin & Bertanggung jawab"];

    const payload = {
        perusahaan, logoText, logoImg, posisi, wilayah, jenisKerja, pref, pendidikan, deadline, syarat: syaratList, email, wa
    };

    if (rasio === "9:16") {
        buatDanUnduhPoster9x16(payload);
    } else if (rasio === "3:4" || rasio === "4:3") {
        buatDanUnduhPoster3x4(payload);
    } else {
        buatDanUnduhPosterCanvas(payload);
    }
}

// =========================================
// POSTER STORY / REELS / TIKTOK 9:16 (1080 x 1920)
// =========================================
function buatDanUnduhPoster9x16(item) {
    const canvas = document.getElementById("posterCanvas");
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
    ctx.beginPath();
    ctx.arc(960, 150, 320, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(110, 1780, 260, 0, Math.PI * 2);
    ctx.fill();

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
        ctx.beginPath();
        ctx.moveTo(104, garisY);
        ctx.lineTo(976, garisY);
        ctx.stroke();

        const infoY = garisY + 54;
        ctx.fillStyle = "#64748b";
        ctx.font = "800 20px sans-serif";
        ctx.fillText("PENEMPATAN", 104, infoY);
        ctx.fillText("BATAS LAMARAN", 675, infoY);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 27px sans-serif";
        const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 104, infoY + 42, 540, 36);

        ctx.fillStyle = "#dc2626";
        ctx.font = "900 27px sans-serif";
        ctx.fillText(item.deadline || "Secepatnya", 675, infoY + 42);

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
            : (item.email ? `EMAIL HRD: ${item.email}` : "LAMAR ONLINE 1-KLIK DI PORTAL LOKER BARAYA");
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
            const aspectRatio = headerLogoImg.width / headerLogoImg.height;
            const targetWidth = targetHeight * aspectRatio;
            ctx.drawImage(headerLogoImg, 1010 - targetWidth, 1698, targetWidth, targetHeight);
            eksporDanUnduhCanvas(item, "9x16");
        };
        headerLogoImg.onerror = function() {
            eksporDanUnduhCanvas(item, "9x16");
        };
        headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
    };

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.onload = function() {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(108, 396, 124, 124, 18) : ctx.rect(108, 396, 124, 124);
            ctx.clip();
            ctx.drawImage(ptImg, 108, 396, 124, 124);
            ctx.restore();
            lanjutkanLayout9x16();
        };
        ptImg.onerror = function() {
            drawRoundedBox(ctx, 104, 392, 132, 132, 22, "#1d4ed8", "#050d2e", 3);
            ctx.fillStyle = "#ffffff";
            ctx.font = "900 46px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText((item.logoText || "PT").substring(0, 3).toUpperCase(), 170, 474);
            ctx.textAlign = "left";
            lanjutkanLayout9x16();
        };
        ptImg.src = item.logoImg;
    } else {
        drawRoundedBox(ctx, 104, 392, 132, 132, 22, "#1d4ed8", "#050d2e", 3);
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 46px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText((item.logoText || "PT").substring(0, 3).toUpperCase(), 170, 474);
        ctx.textAlign = "left";
        lanjutkanLayout9x16();
    }
}

// =========================================
// POSTER PORTRAIT UKURAN 3:4 (1080 x 1440)
// =========================================
function buatDanUnduhPoster3x4(item) {
    const canvas = document.getElementById("posterCanvas");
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
    ctx.beginPath();
    ctx.arc(980, 110, 280, 0, Math.PI * 2);
    ctx.fill();

    gambarVektorGedungSate(ctx, 540, 285, 0.95, "rgba(255, 255, 255, 0.12)");

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 34px sans-serif";
    ctx.fillText("LOKER BARAYA", 70, 105);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 19px sans-serif";
    ctx.fillText("PORTAL LOWONGAN KERJA BANDUNG RAYA", 70, 137);

    drawRoundedBox(ctx, 750, 70, 260, 58, 14, "#f97316", "#ffffff", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 23px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WE ARE HIRING", 880, 107);
    ctx.textAlign = "left";

    drawRoundedBox(ctx, 64, 275, 952, 995, 28, "#ffffff", "#3b82f6", 5);
    drawRoundedBox(ctx, 104, 318, 124, 124, 20, "#eff6ff", "#1d4ed8", 3);

    const lanjutkanLayout3x4 = () => {
        ctx.fillStyle = "#1e3a8a";
        ctx.font = "800 27px sans-serif";
        ctx.fillText(item.perusahaan.toUpperCase(), 252, 360);

        const pendLabel = (item.pendidikan || "SMA/SMK").toUpperCase();
        ctx.font = "900 20px sans-serif";
        const pendWidth = ctx.measureText(pendLabel).width + 36;
        drawRoundedBox(ctx, 252, 384, pendWidth, 44, 10, "#dbeafe", "#1d4ed8", 2);
        ctx.fillStyle = "#1d4ed8";
        ctx.fillText(pendLabel, 270, 413);

        const tipeLabel = `${item.jenisKerja || "Full Time"} • ${item.pref || "WFO"}`.toUpperCase();
        const tipeX = 252 + pendWidth + 14;
        const tipeWidth = ctx.measureText(tipeLabel).width + 36;
        drawRoundedBox(ctx, tipeX, 384, tipeWidth, 44, 10, "#ffedd5", "#f97316", 2);
        ctx.fillStyle = "#c2410c";
        ctx.fillText(tipeLabel, tipeX + 18, 413);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 52px sans-serif";
        const akhirYJudul = wrapText(ctx, item.posisi, 104, 515, 872, 62);

        const garisY = Math.max(akhirYJudul + 22, 565);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(104, garisY);
        ctx.lineTo(976, garisY);
        ctx.stroke();

        const infoY = garisY + 48;
        ctx.fillStyle = "#64748b";
        ctx.font = "800 19px sans-serif";
        ctx.fillText("PENEMPATAN", 104, infoY);
        ctx.fillText("BATAS LAMARAN", 680, infoY);

        ctx.fillStyle = "#0f172a";
        ctx.font = "900 25px sans-serif";
        const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 104, infoY + 38, 540, 34);

        ctx.fillStyle = "#dc2626";
        ctx.font = "900 25px sans-serif";
        ctx.fillText(item.deadline || "Secepatnya", 680, infoY + 38);

        const boxY = Math.max(akhirYWilayah + 32, infoY + 72);
        const boxHeight = 1230 - boxY;
        drawRoundedBox(ctx, 104, boxY, 872, boxHeight, 18, "#f8fafc", "#1d4ed8", 2.5);

        ctx.fillStyle = "#1d4ed8";
        ctx.font = "900 23px sans-serif";
        ctx.fillText("KUALIFIKASI PELAMAR:", 136, boxY + 44);

        ctx.fillStyle = "#1e293b";
        ctx.font = "700 23px sans-serif";
        let syaratList = Array.isArray(item.syarat) ? item.syarat : [item.syarat];
        let yPos = boxY + 86;
        syaratList.slice(0, 7).forEach((s) => {
            if (yPos < boxY + boxHeight - 20) {
                ctx.fillStyle = "#f97316";
                ctx.fillRect(136, yPos - 15, 11, 11);
                ctx.fillStyle = "#1e293b";
                const teksSyarat = s.length > 56 ? s.substring(0, 53) + "..." : s;
                ctx.fillText(teksSyarat, 160, yPos);
                yPos += 42;
            }
        });

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 25px sans-serif";
        const infoKontak = item.wa ? `WA HRD: ${item.wa}` : (item.email ? `Email: ${item.email}` : "Lamar Online 1-Klik");
        ctx.fillText(infoKontak, 70, 1340);

        ctx.fillStyle = "#fdba74";
        ctx.font = "800 21px sans-serif";
        ctx.fillText("IG & TikTok: @loker.baraya", 70, 1376);

        const headerLogoImg = new Image();
        headerLogoImg.crossOrigin = "anonymous";
        headerLogoImg.onload = function() {
            const targetHeight = 72;
            const aspectRatio = headerLogoImg.width / headerLogoImg.height;
            const targetWidth = targetHeight * aspectRatio;
            ctx.drawImage(headerLogoImg, 1010 - targetWidth, 1312, targetWidth, targetHeight);
            eksporDanUnduhCanvas(item, "3x4");
        };
        headerLogoImg.onerror = function() {
            eksporDanUnduhCanvas(item, "3x4");
        };
        headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
    };

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.onload = function() {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(108, 322, 116, 116, 16) : ctx.rect(108, 322, 116, 116);
            ctx.clip();
            ctx.drawImage(ptImg, 108, 322, 116, 116);
            ctx.restore();
            lanjutkanLayout3x4();
        };
        ptImg.onerror = function() {
            drawRoundedBox(ctx, 104, 318, 124, 124, 20, "#1d4ed8", "#050d2e", 3);
            ctx.fillStyle = "#ffffff";
            ctx.font = "900 44px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText((item.logoText || "PT").substring(0, 3).toUpperCase(), 166, 395);
            ctx.textAlign = "left";
            lanjutkanLayout3x4();
        };
        ptImg.src = item.logoImg;
    } else {
        drawRoundedBox(ctx, 104, 318, 124, 124, 20, "#1d4ed8", "#050d2e", 3);
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 44px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText((item.logoText || "PT").substring(0, 3).toUpperCase(), 166, 395);
        ctx.textAlign = "left";
        lanjutkanLayout3x4();
    }
}

// =========================================
// POSTER SQUARE UKURAN 1:1 (1080 x 1080)
// =========================================
function buatDanUnduhPosterCanvas(item) {
    const canvas = document.getElementById("posterCanvas");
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
    ctx.beginPath();
    ctx.arc(980, 100, 260, 0, Math.PI * 2);
    ctx.fill();

    gambarVektorGedungSate(ctx, 540, 245, 0.9, "rgba(255, 255, 255, 0.12)");

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px sans-serif";
    ctx.fillText("LOKER BARAYA", 70, 95);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 18px sans-serif";
    ctx.fillText("PORTAL LOWONGAN KERJA BANDUNG RAYA", 70, 125);

    drawRoundedBox(ctx, 760, 62, 250, 56, 14, "#f97316", "#ffffff", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WE ARE HIRING", 885, 98);
    ctx.textAlign = "left";

    drawRoundedBox(ctx, 64, 235, 952, 705, 28, "#ffffff", "#3b82f6", 5);
    drawRoundedBox(ctx, 104, 275, 116, 116, 20, "#eff6ff", "#1d4ed8", 3);

    if (item.logoImg) {
        const ptImg = new Image();
        ptImg.onload = function() {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(108, 279, 108, 108, 16) : ctx.rect(108, 279, 108, 108);
            ctx.clip();
            ctx.drawImage(ptImg, 108, 279, 108, 108);
            ctx.restore();
            lanjutkanLayoutPosterProfesional(ctx, item);
        };
        ptImg.onerror = function() {
            gambarInisialLogoPT(ctx, item.logoText || "PT");
            lanjutkanLayoutPosterProfesional(ctx, item);
        };
        ptImg.src = item.logoImg;
    } else {
        gambarInisialLogoPT(ctx, item.logoText || "PT");
        lanjutkanLayoutPosterProfesional(ctx, item);
    }
}

function gambarInisialLogoPT(ctx, teks) {
    drawRoundedBox(ctx, 104, 275, 116, 116, 20, "#1d4ed8", "#050d2e", 3);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 42px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(teks.substring(0, 3).toUpperCase(), 162, 348);
    ctx.textAlign = "left";
}

function lanjutkanLayoutPosterProfesional(ctx, item) {
    ctx.fillStyle = "#1e3a8a";
    ctx.font = "800 26px sans-serif";
    ctx.fillText(item.perusahaan.toUpperCase(), 245, 315);

    const pendLabel = (item.pendidikan || "SMA/SMK").toUpperCase();
    ctx.font = "900 19px sans-serif";
    const pendWidth = ctx.measureText(pendLabel).width + 36;
    drawRoundedBox(ctx, 245, 336, pendWidth, 42, 10, "#dbeafe", "#1d4ed8", 2);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillText(pendLabel, 263, 364);

    const tipeLabel = `${item.jenisKerja || "Full Time"} • ${item.pref || "WFO"}`.toUpperCase();
    const tipeX = 245 + pendWidth + 14;
    const tipeWidth = ctx.measureText(tipeLabel).width + 36;
    drawRoundedBox(ctx, tipeX, 336, tipeWidth, 42, 10, "#ffedd5", "#f97316", 2);
    ctx.fillStyle = "#c2410c";
    ctx.fillText(tipeLabel, tipeX + 18, 364);

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 48px sans-serif";
    const akhirYJudul = wrapText(ctx, item.posisi, 104, 460, 872, 56);

    const garisY = Math.max(akhirYJudul + 14, 498);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(104, garisY);
    ctx.lineTo(976, garisY);
    ctx.stroke();

    const infoY = garisY + 42;
    ctx.fillStyle = "#64748b";
    ctx.font = "800 18px sans-serif";
    ctx.fillText("PENEMPATAN", 104, infoY);
    ctx.fillText("BATAS LAMARAN", 680, infoY);

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 24px sans-serif";
    const akhirYWilayah = wrapText(ctx, item.wilayah || "Bandung Raya", 104, infoY + 34, 540, 32);

    ctx.fillStyle = "#dc2626";
    ctx.font = "900 24px sans-serif";
    ctx.fillText(item.deadline || "Secepatnya", 680, infoY + 34);

    const boxY = Math.max(akhirYWilayah + 26, infoY + 62);
    const boxHeight = 905 - boxY;
    drawRoundedBox(ctx, 104, boxY, 872, boxHeight, 18, "#f8fafc", "#1d4ed8", 2.5);

    ctx.fillStyle = "#1d4ed8";
    ctx.font = "900 22px sans-serif";
    ctx.fillText("KUALIFIKASI PELAMAR:", 134, boxY + 40);

    ctx.fillStyle = "#1e293b";
    ctx.font = "700 22px sans-serif";
    let syaratList = Array.isArray(item.syarat) ? item.syarat : [item.syarat];
    let yPos = boxY + 78;
    syaratList.slice(0, 4).forEach((s) => {
        if (yPos < boxY + boxHeight - 15) {
            ctx.fillStyle = "#f97316";
            ctx.fillRect(134, yPos - 14, 10, 10);
            ctx.fillStyle = "#1e293b";
            const teksSyarat = s.length > 58 ? s.substring(0, 55) + "..." : s;
            ctx.fillText(teksSyarat, 156, yPos);
            yPos += 36;
        }
    });

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 24px sans-serif";
    const infoKontak = item.wa ? `WA HRD: ${item.wa}` : (item.email ? `Email: ${item.email}` : "Lamar Online 1-Klik");
    ctx.fillText(infoKontak, 70, 995);

    ctx.fillStyle = "#fdba74";
    ctx.font = "800 20px sans-serif";
    ctx.fillText("IG & TikTok: @loker.baraya", 70, 1028);

    const headerLogoImg = new Image();
    headerLogoImg.crossOrigin = "anonymous";
    headerLogoImg.onload = function() {
        const targetHeight = 68;
        const aspectRatio = headerLogoImg.width / headerLogoImg.height;
        const targetWidth = targetHeight * aspectRatio;
        ctx.drawImage(headerLogoImg, 1010 - targetWidth, 968, targetWidth, targetHeight);
        eksporDanUnduhCanvas(item, "1x1");
    };
    headerLogoImg.onerror = function() {
        eksporDanUnduhCanvas(item, "1x1");
    };
    headerLogoImg.src = "https://i.imgur.com/s0IXADy.png";
}

function eksporDanUnduhCanvas(item, suffix = "1x1") {
    const canvas = document.getElementById("posterCanvas");
    const link = document.createElement('a');
    link.download = `Poster_${suffix}_LokerBaraya_${item.perusahaan.replace(/\s+/g, '_')}_${item.posisi.replace(/\s+/g, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    tampilkanNotifToast(`Poster Loker (${suffix.replace('x', ':')}) berhasil diunduh!`);
}

function drawRoundedBox(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    ctx.beginPath();
    if (ctx.roundRect) {
        ctx.roundRect(x, y, w, h, r);
    } else {
        ctx.rect(x, y, w, h);
    }
    if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth || 2;
        ctx.stroke();
    }
}

function gambarVektorGedungSate(ctx, centerX, topY, scale, color) {
    ctx.save();
    ctx.translate(centerX, topY);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    ctx.fillRect(-3, -65, 6, 65);
    ctx.beginPath(); ctx.arc(0, -52, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -34, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -16, 8, 0, Math.PI * 2); ctx.fill();

    const pathMenara = new Path2D("M -38 0 L 38 0 L 52 22 L -52 22 Z M -44 26 L 44 26 L 62 52 L -62 52 Z M -48 52 L 48 52 L 48 130 L -48 130 Z");
    ctx.fill(pathMenara);

    const pathSayap = new Path2D("M -220 95 L -54 95 L -54 190 L -220 190 Z M 54 95 L 220 95 L 220 190 L 54 190 Z M -245 190 L 245 190 L 245 215 L -245 215 Z");
    ctx.fill(pathSayap);

    ctx.restore();
}

function wrapText(context, text, x, y, maxWidth, lineHeight) {
    let words = text.split(' ');
    let line = '';
    for (let n = 0; n < words.length; n++) {
        let testLine = line + words[n] + ' ';
        let metrics = context.measureText(testLine);
        if (metrics.width > maxWidth && n > 0) {
            context.fillText(line.trim(), x, y);
            line = words[n] + ' ';
            y += lineHeight;
        } else {
            line = testLine;
        }
    }
    context.fillText(line.trim(), x, y);
    return y;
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
window.simpanEditLokerInline = simpanEditLokerInline;
window.tutupEditorLokerInline = tutupEditorLokerInline;
window.duplikatLowongan = duplikatLowongan;
window.toggleStatusBukaLowongan = toggleStatusBukaLowongan;
window.konfirmasiBersihkanLokerKedaluwarsa = konfirmasiBersihkanLokerKedaluwarsa;
window.hapusLowongan = hapusLowongan;
window.renderAdminDaftarLoker = renderAdminDaftarLoker;
window.renderAdminDaftarPT = renderAdminDaftarPT;
window.bukaEditProfilPT = bukaEditProfilPT;
window.simpanEditProfilPtInline = simpanEditProfilPtInline;
window.tutupEditorPtInline = tutupEditorPtInline;
window.hapusProfilPTAdmin = hapusProfilPTAdmin;
window.pilihModeKelolaAdmin = pilihModeKelolaAdmin;
window.salinFormatShareAdmin = salinFormatShareAdmin;
window.exportDatabaseJSON = exportDatabaseJSON;
window.importDatabaseJSON = importDatabaseJSON;
window.salinFormatShareById = salinFormatShareById;
window.unduhPosterById = unduhPosterById;
window.unduhPosterDariAdmin = unduhPosterDariAdmin;
