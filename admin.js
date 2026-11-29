// admin.js
import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const MAKS_UKURAN_LOGO_BYTES = 400 * 1024; // Maksimal 400 KB agar Firestore tetap ringan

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
                    pesanErr = "Domain localhost belum diizinkan di Firebase Console > Authentication > Settings > Authorized domains.";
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

function editLowongan(id) {
    const item = window.dataLoker.find(l => String(l.id) === String(id));
    if (item) isiFormDariItem(item, false);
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
// KELOLA, EDIT & HAPUS PROFIL PERUSAHAAN (PT)
// =========================================
function renderAdminDaftarPT() {
    const container = document.getElementById("adminDaftarPtContainer");
    if (!container) return;

    container.innerHTML = "";
    if (!window.dataProfilPT || window.dataProfilPT.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.5rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Belum ada data perusahaan terdaftar.</div>`;
        return;
    }

    window.dataProfilPT.forEach(pt => {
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
            ? `<button type="button" onclick="hapusProfilPTAdmin('${idJs}', '${namaJs}')" class="btn-mini-admin" style="background:#ef4444;">Hapus</button>`
            : '';

        const card = document.createElement("div");
        card.className = "loker-card";
        card.innerHTML = `
            <div class="card-top-row" style="align-items: center;">
                <div style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0;">
                    <div class="company-logo-box" style="width: 40px; height: 40px;">${logoContent}</div>
                    <div style="min-width: 0;">
                        <h3 class="loker-title" style="font-size: 14px; display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                            ${namaAman} ${verifiedBadge}
                        </h3>
                        <div style="font-size: 11px; color: var(--text-muted); font-weight: 700;">${industriAman} &bull; ${pegawaiAman}</div>
                    </div>
                </div>
                <div style="display: flex; gap: 6px; flex-shrink: 0;">
                    <button type="button" onclick="bukaEditProfilPT('${idJs}', '${namaJs}')" class="btn-mini-admin" style="background:#0ea5e9;">Edit PT</button>
                    ${tombolHapus}
                </div>
            </div>
        `;
        container.appendChild(card);
    });
}

function bukaEditProfilPT(id, namaPt) {
    const sesi = cekSesiAdminAktif();
    if (!sesi) return;
    const { db } = sesi;

    const pt = window.dataProfilPT.find(p => (id && String(p.id) === String(id)) || p.nama.toLowerCase() === String(namaPt || "").toLowerCase());
    if (!pt) return;

    bukaCustomPopup({
        judul: `Edit Profil: ${escapeHTML(pt.nama || "")}`,
        isiHTML: `
            <div style="text-align: left; display: flex; flex-direction: column; gap: 8px; max-height: 62vh; overflow-y: auto; padding-right: 4px;">
                <div>
                    <label style="font-size: 10px; font-weight: 800;">Nama Perusahaan</label>
                    <input type="text" id="editPtNama" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.nama || '')}">
                </div>
                <div style="display: grid; grid-template-columns: 80px 1fr; gap: 6px;">
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">Inisial</label>
                        <input type="text" id="editPtLogoText" class="search-input" style="padding-left: 10px; text-align: center;" value="${escapeHTML(pt.logo || '')}">
                    </div>
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">Ganti Logo (Maks. 400 KB)</label>
                        <input type="file" id="editPtLogoFile" accept="image/*" class="search-input" style="padding: 6px;">
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">Sektor Industri</label>
                        <input type="text" id="editPtIndustri" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.industri || 'Manufaktur')}">
                    </div>
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">Jumlah Pegawai</label>
                        <input type="text" id="editPtPegawai" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.jumlahPegawai || '10 - 50 pegawai')}">
                    </div>
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800;">Tentang / Profil Perusahaan</label>
                    <textarea id="editPtProfil" class="search-input" style="height: 65px; padding-left: 10px; resize: vertical;">${escapeHTML(pt.profilPt || '')}</textarea>
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800;">Alamat Lengkap</label>
                    <input type="text" id="editPtAlamat" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.alamat || '')}">
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">Email HRD</label>
                        <input type="email" id="editPtEmail" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.email || '')}">
                    </div>
                    <div>
                        <label style="font-size: 10px; font-weight: 800;">WhatsApp HRD</label>
                        <input type="text" id="editPtWa" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.wa || '')}">
                    </div>
                </div>
                <div>
                    <label style="font-size: 10px; font-weight: 800;">Website Resmi</label>
                    <input type="text" id="editPtWebsite" class="search-input" style="padding-left: 10px;" value="${escapeHTML(pt.website || '')}">
                </div>
                <label style="font-size: 12px; font-weight: 800; display: flex; align-items: center; gap: 6px; margin-top: 4px; cursor: pointer;">
                    <input type="checkbox" id="editPtVerified" ${pt.verified ? 'checked' : ''} style="width: 16px; height: 16px;"> Centang Biru (Verified PT)
                </label>
            </div>
        `,
        tombolBatal: "Batal",
        tombolOk: "Simpan Profil PT",
        kelasTombolOk: "btn-popup-confirm",
        onConfirm: async () => {
            const sesiAktif = cekSesiAdminAktif();
            if (!sesiAktif) return false;

            const fileInput = document.getElementById("editPtLogoFile");
            let logoImgBaru = pt.logoImg || "";

            if (fileInput && fileInput.files && fileInput.files[0]) {
                const file = fileInput.files[0];
                if (!file.type.startsWith("image/")) {
                    tampilkanNotifToast("File logo harus berupa gambar.");
                    return false;
                }
                if (file.size > MAKS_UKURAN_LOGO_BYTES) {
                    tampilkanNotifToast("Ukuran logo maksimal 400 KB.");
                    return false;
                }
                logoImgBaru = await new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (e) => resolve(e.target.result);
                    reader.readAsDataURL(file);
                });
            }

            const updatedData = {
                nama: document.getElementById("editPtNama").value.trim() || pt.nama,
                logo: document.getElementById("editPtLogoText").value.trim() || pt.logo,
                logoImg: logoImgBaru,
                industri: document.getElementById("editPtIndustri").value.trim() || "Umum",
                jumlahPegawai: document.getElementById("editPtPegawai").value.trim() || "10 - 50 pegawai",
                profilPt: document.getElementById("editPtProfil").value.trim(),
                alamat: document.getElementById("editPtAlamat").value.trim(),
                email: document.getElementById("editPtEmail").value.trim(),
                wa: document.getElementById("editPtWa").value.trim(),
                website: document.getElementById("editPtWebsite").value.trim(),
                verified: document.getElementById("editPtVerified").checked
            };

            try {
                if (pt.id) {
                    await updateDoc(doc(db, "profilPT", String(pt.id)), updatedData);
                } else {
                    await addDoc(collection(db, "profilPT"), updatedData);
                }
                tampilkanNotifToast("Profil perusahaan berhasil diperbarui!");
                return true;
            } catch (err) {
                tampilkanNotifToast("Gagal menyimpan profil PT: " + err.message);
                return false;
            }
        }
    });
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
// DAFTAR LOKER ADMIN + STATISTIK KLIK LAMAR + PENCARIAN
// =========================================
let adminSearchKeyword = "";

function renderAdminDaftarLoker() {
    const container = document.getElementById("adminDaftarLokerContainer");
    if (!container) return;

    let toolbar = document.getElementById("adminLokerToolbar");
    if (!toolbar) {
        toolbar = document.createElement("div");
        toolbar.id = "adminLokerToolbar";
        toolbar.style.marginBottom = "12px";
        container.parentNode.insertBefore(toolbar, container);
    }

    const totalLoker = window.dataLoker.length;
    const totalAktif = window.dataLoker.filter(l => !cekStatusKedaluwarsaAdmin(l)).length;
    const totalSemuaKlik = window.dataLoker.reduce((acc, l) => acc + (Number(l.totalKlikLamar) || 0), 0);

    toolbar.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px;">
            <div class="brutal-card" style="padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 900; color: var(--color-primary);">${totalLoker}</div>
                <div style="font-size: 10px; font-weight: 800; color: var(--text-muted); text-transform: uppercase;">Total Loker</div>
            </div>
            <div class="brutal-card" style="padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 900; color: #16a34a;">${totalAktif}</div>
                <div style="font-size: 10px; font-weight: 800; color: var(--text-muted); text-transform: uppercase;">Masih Buka</div>
            </div>
            <div class="brutal-card" style="padding: 10px; text-align: center;">
                <div style="font-size: 18px; font-weight: 900; color: #7c3aed;">${totalSemuaKlik}</div>
                <div style="font-size: 10px; font-weight: 800; color: var(--text-muted); text-transform: uppercase;">Total Klik Lamar</div>
            </div>
        </div>
        <input type="text" id="adminFilterLokerInput" class="search-input" style="padding-left: 12px;" placeholder="Cari loker admin (posisi / PT / wilayah)..." value="${escapeHTML(adminSearchKeyword)}">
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

    container.innerHTML = "";
    const filteredLoker = window.dataLoker.filter(item => {
        if (!adminSearchKeyword.trim()) return true;
        const kw = adminSearchKeyword.toLowerCase();
        return (item.posisi || "").toLowerCase().includes(kw) ||
               (item.perusahaan || "").toLowerCase().includes(kw) ||
               (item.wilayah || "").toLowerCase().includes(kw);
    });

    if (filteredLoker.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding: 1.5rem; color:var(--text-muted); font-size:12px; background:var(--card-bg); border:1px solid var(--border-color); border-radius:12px; font-weight:700;">Belum ada lowongan sesuai pencarian.</div>`;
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
        card.className = `loker-card ${isClosed ? 'closed' : ''}`;
        card.innerHTML = `
            <div class="card-top-row">
                <div class="card-main-info">
                    <div class="card-top-info">
                        <span>${statusLabel} <span class="job-type-tag">${jenisKerjaAman}</span> &bull; <span style="font-weight:800; color:var(--color-primary);">${prefAman}</span></span>
                        <span>${wilayahAman}</span>
                    </div>
                    <h2 class="loker-title">${posisiAman}</h2>
                </div>
                <div style="display: flex; gap: 5px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end;">
                    <button type="button" onclick="duplikatLowongan('${idJs}')" class="btn-mini-admin" style="background:#8b5cf6;" title="Duplikat Loker">Duplikat</button>
                    <button type="button" onclick="editLowongan('${idJs}')" class="btn-mini-admin" style="background:#0ea5e9;">Edit</button>
                    <button type="button" onclick="hapusLowongan('${idJs}')" class="btn-mini-admin" style="background:#ef4444;">Hapus</button>
                </div>
            </div>
            <div class="card-company-row" style="margin-bottom: 6px; display: flex; justify-content: space-between; align-items: center;">
                <span class="company-name">${perusahaanAman}</span>
                <span style="font-size: 10px; font-weight: 700; color: var(--text-muted);">Exp: ${deadlineAman}</span>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; background: rgba(124, 58, 237, 0.08); border: 1px solid rgba(124, 58, 237, 0.25); border-radius: 8px; padding: 6px 10px; margin-bottom: 8px; font-size: 11px;">
                <span style="font-weight: 900; color: #6d28d9;">Total Klik Lamar: ${totalKlik}x</span>
                <span style="font-weight: 700; color: var(--text-muted);">WA: ${klikWa} &bull; Email: ${klikEmail} &bull; Web: ${klikWeb}</span>
            </div>
            <div class="admin-quick-actions" style="display: flex; gap: 5px; flex-wrap: wrap;">
                <button type="button" onclick="toggleStatusBukaLowongan('${idJs}')" class="btn-mini-admin" style="background:${isClosed ? '#16a34a' : '#f59e0b'};">${isClosed ? 'Buka Lagi' : 'Tutup'}</button>
                <button type="button" onclick="salinFormatShareById('${idJs}', 'wa')" class="btn-mini-admin" style="background:#22c55e;">Salin WA</button>
                <button type="button" onclick="salinFormatShareById('${idJs}', 'tiktok')" class="btn-mini-admin" style="background:#0f172a;">TikTok</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '1:1')" class="btn-mini-admin" style="background:#10b981;">1:1</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '3:4')" class="btn-mini-admin" style="background:#0284c7;">3:4</button>
                <button type="button" onclick="unduhPosterById('${idJs}', '9:16')" class="btn-mini-admin" style="background:#7c3aed;">9:16</button>
            </div>
        `;
        container.appendChild(card);
    });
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
window.duplikatLowongan = duplikatLowongan;
window.toggleStatusBukaLowongan = toggleStatusBukaLowongan;
window.konfirmasiBersihkanLokerKedaluwarsa = konfirmasiBersihkanLokerKedaluwarsa;
window.hapusLowongan = hapusLowongan;
window.renderAdminDaftarLoker = renderAdminDaftarLoker;
window.renderAdminDaftarPT = renderAdminDaftarPT;
window.bukaEditProfilPT = bukaEditProfilPT;
window.hapusProfilPTAdmin = hapusProfilPTAdmin;
window.salinFormatShareAdmin = salinFormatShareAdmin;
window.exportDatabaseJSON = exportDatabaseJSON;
window.importDatabaseJSON = importDatabaseJSON;
window.salinFormatShareById = salinFormatShareById;
window.unduhPosterById = unduhPosterById;
window.unduhPosterDariAdmin = unduhPosterDariAdmin;
