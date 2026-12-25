// =========================================================
// KONSTANTA PATOKAN SIKLUS (SAMA PERSIS DENGAN VERSI 1)
// =========================================================
const REGU = ['A', 'B', 'C', 'D'];
const BASE_UTC = [
  Date.UTC(2024, 11, 27), // A: 2024-12-27
  Date.UTC(2024, 11, 24), // B: 2024-12-24
  Date.UTC(2024, 11, 21), // C: 2024-12-21
  Date.UTC(2024, 11, 18), // D: 2024-12-18
];
const MS_PER_DAY = 86400000;

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const STORAGE_LIBUR_KEY = 'jadwal_blownfilm_libur_v2';
const STORAGE_SOROT_KEY = 'jadwal_blownfilm_sorot_v2';
const STORAGE_LEMBUR_KEY = 'jadwal_blownfilm_lembur_v2';

// Warna RGB untuk ekspor PDF (sesuai warna patokan v1)
const PDF_REGU_COLORS = {
  A: [255, 119, 119], // #f77
  B: [17, 170, 255],  // #1af
  C: [255, 170, 17],  // #fa1
  D: [119, 119, 255], // #77f
};

// =========================================================
// STATE APLIKASI
// =========================================================
const todayObj = new Date();
const TODAY_ISO = toIsoDate(todayObj.getFullYear(), todayObj.getMonth() + 1, todayObj.getDate());

const state = {
  activeView: 'bulanan',
  bulanAktif: todayObj.getMonth() + 1,
  tahunAktif: todayObj.getFullYear(),
  tahunTahunan: todayObj.getFullYear(),
  bulanLembur: todayObj.getMonth() + 1,
  tahunLembur: todayObj.getFullYear(),
  sorotRegu: localStorage.getItem(STORAGE_SOROT_KEY) || 'ALL',
  liburManual: loadLiburManual(),   // Hanya data manual / import Excel
  catatanLembur: loadCatatanLembur(), // Array { id, tanggal, shift, durasi, keterangan }
  renderTahunanToken: 0,
  tahunanSudahRenderUntuk: null,
};

// =========================================================
// DATA LIBUR GABUNGAN (libur.js + localStorage)
// =========================================================
function getLiburBawaan() {
  return typeof LIBUR_BAWAAN !== 'undefined' && LIBUR_BAWAAN ? LIBUR_BAWAAN : {};
}

function getEffectiveLiburMap() {
  // Data manual / import Excel menimpa libur.js jika tanggalnya sama
  return { ...getLiburBawaan(), ...state.liburManual };
}

function loadLiburManual() {
  try {
    const raw = localStorage.getItem(STORAGE_LIBUR_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLiburManual() {
  localStorage.setItem(STORAGE_LIBUR_KEY, JSON.stringify(state.liburManual));
  updateBadgeLibur();
}

function getSortedLiburEntries() {
  return Object.entries(getEffectiveLiburMap()).sort((a, b) => a[0].localeCompare(b[0]));
}

// =========================================================
// PENYIMPANAN CATATAN LEMBUR (localStorage)
// =========================================================
function loadCatatanLembur() {
  try {
    const raw = localStorage.getItem(STORAGE_LEMBUR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCatatanLembur() {
  localStorage.setItem(STORAGE_LEMBUR_KEY, JSON.stringify(state.catatanLembur));
}

// =========================================================
// UTILITAS TANGGAL & PERHITUNGAN SHIFT (MURNI UTC)
// =========================================================
function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function toDisplayDate(year, month, day) {
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

function isoToDisplay(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function parseIsoParts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function cekTgl(diffDays) {
  const mod = ((diffDays % 12) + 12) % 12;
  if (mod > 0 && mod < 4) return 'shift3';
  if (mod > 4 && mod < 8) return 'shift2';
  if (mod > 8 && mod < 12) return 'shift1';
  return 'libur';
}

function hitungJadwalTanggal(year, month, day) {
  const targetUtc = Date.UTC(year, month - 1, day);
  const dayIndex = new Date(targetUtc).getUTCDay();
  const iso = toIsoDate(year, month, day);
  const liburMap = getEffectiveLiburMap();

  const hasil = {
    iso,
    display: toDisplayDate(year, month, day),
    dayNum: day,
    dayIndex,
    hari: NAMA_HARI[dayIndex],
    shift1: '',
    shift2: '',
    shift3: '',
    libur: '',
    ketLibur: liburMap[iso] || '',
    kjkShifts: [], // Shift yang kelebihan jam kerja (hari ke-3 jatuh di Minggu)
    kjkLabel: '',
  };

  const shiftNames = { shift1: 'Shift 1', shift2: 'Shift 2', shift3: 'Shift 3' };
  const kjkTexts = [];

  for (let i = 0; i < REGU.length; i++) {
    const diffDays = Math.round((targetUtc - BASE_UTC[i]) / MS_PER_DAY);
    const mod = ((diffDays % 12) + 12) % 12;
    const shiftKey = cekTgl(diffDays);
    hasil[shiftKey] = REGU[i];

    // Hari ketiga di setiap shift (mod 3, 7, 11) dan jatuh pada hari Minggu (0)
    if (dayIndex === 0 && (mod === 3 || mod === 7 || mod === 11)) {
      hasil.kjkShifts.push(shiftKey);
      kjkTexts.push(`Regu ${REGU[i]} (${shiftNames[shiftKey]})`);
    }
  }

  if (kjkTexts.length > 0) {
    hasil.kjkLabel = kjkTexts.join(', ');
  }

  return hasil;
}

function getJadwalBulan(year, month) {
  const totalDays = getDaysInMonth(year, month);
  const rows = [];
  const daftarLibur = [];
  const daftarKjk = [];

  for (let d = 1; d <= totalDays; d++) {
    const row = hitungJadwalTanggal(year, month, d);
    rows.push(row);
    if (row.ketLibur) {
      daftarLibur.push({ tanggal: row.display, keterangan: row.ketLibur });
    }
    if (row.kjkLabel) {
      daftarKjk.push({ tanggal: row.display, keterangan: row.kjkLabel });
    }
  }

  return { rows, daftarLibur, daftarKjk };
}

// =========================================================
// UTILITAS UNDUH BASE64 (TANPA BLOB)
// =========================================================
function downloadBase64(base64Data, mimeType, filename) {
  const link = document.createElement('a');
  link.href = `data:${mimeType};base64,${base64Data}`;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// =========================================================
// REFERENSI DOM
// =========================================================
const dom = {
  navTabs: document.querySelectorAll('.nav-tab'),
  views: {
    bulanan: document.getElementById('view-bulanan'),
    tahunan: document.getElementById('view-tahunan'),
    lembur: document.getElementById('view-lembur'),
  },
  badgeJumlahLibur: document.getElementById('badgeJumlahLibur'),

  // Cari tanggal
  inputCariTanggal: document.getElementById('inputCariTanggal'),
  btnCariHariIni: document.getElementById('btnCariHariIni'),
  btnLompatBulan: document.getElementById('btnLompatBulan'),
  hasilCariTanggal: document.getElementById('hasilCariTanggal'),

  // Bulanan
  btnPrevBulan: document.getElementById('btnPrevBulan'),
  btnNextBulan: document.getElementById('btnNextBulan'),
  selectBulan: document.getElementById('selectBulan'),
  inputTahunBulanan: document.getElementById('inputTahunBulanan'),
  btnBulanIni: document.getElementById('btnBulanIni'),
  filterReguBulanan: document.getElementById('filterReguBulanan'),
  tbodyBulanan: document.getElementById('tbodyBulanan'),
  hariLiburBulanan: document.getElementById('hariLiburBulanan'),

  // Tahunan
  btnPrevTahun: document.getElementById('btnPrevTahun'),
  btnNextTahun: document.getElementById('btnNextTahun'),
  inputTahunTahunan: document.getElementById('inputTahunTahunan'),
  btnExportXlsx: document.getElementById('btnExportXlsx'),
  btnExportPdf: document.getElementById('btnExportPdf'),
  loadingTahunan: document.getElementById('loadingTahunan'),
  loadingText: document.getElementById('loadingText'),
  loadingBar: document.getElementById('loadingBar'),
  containerTahunan: document.getElementById('containerTahunan'),

  // Catatan Lembur
  formLembur: document.getElementById('formLembur'),
  editLemburId: document.getElementById('editLemburId'),
  inputLemburTanggal: document.getElementById('inputLemburTanggal'),
  inputLemburDurasi: document.getElementById('inputLemburDurasi'),
  selectLemburShift: document.getElementById('selectLemburShift'),
  inputLemburKet: document.getElementById('inputLemburKet'),
  btnSimpanLembur: document.getElementById('btnSimpanLembur'),
  btnBatalEditLembur: document.getElementById('btnBatalEditLembur'),
  btnPrevBulanLembur: document.getElementById('btnPrevBulanLembur'),
  btnNextBulanLembur: document.getElementById('btnNextBulanLembur'),
  selectBulanLembur: document.getElementById('selectBulanLembur'),
  inputTahunLembur: document.getElementById('inputTahunLembur'),
  totalCatatanLembur: document.getElementById('totalCatatanLembur'),
  totalJamLembur: document.getElementById('totalJamLembur'),
  btnExportLemburXlsx: document.getElementById('btnExportLemburXlsx'),
  btnHapusSemuaLembur: document.getElementById('btnHapusSemuaLembur'),
  tbodyLembur: document.getElementById('tbodyLembur'),

  // Modal Libur
  btnBukaLibur: document.getElementById('btnBukaLibur'),
  btnTutupLibur: document.getElementById('btnTutupLibur'),
  modalLibur: document.getElementById('modalLibur'),
  formLibur: document.getElementById('formLibur'),
  editTanggalAsli: document.getElementById('editTanggalAsli'),
  inputTanggalLibur: document.getElementById('inputTanggalLibur'),
  inputKetLibur: document.getElementById('inputKetLibur'),
  btnSimpanLibur: document.getElementById('btnSimpanLibur'),
  btnBatalEdit: document.getElementById('btnBatalEdit'),
  inputImportLibur: document.getElementById('inputImportLibur'),
  btnTriggerImport: document.getElementById('btnTriggerImport'),
  btnExportLibur: document.getElementById('btnExportLibur'),
  btnHapusSemuaLibur: document.getElementById('btnHapusSemuaLibur'),
  statusExcel: document.getElementById('statusExcel'),
  jumlahLiburModal: document.getElementById('jumlahLiburModal'),
  cariLiburModal: document.getElementById('cariLiburModal'),
  daftarLiburModal: document.getElementById('daftarLiburModal'),
};

// =========================================================
// RENDER: CARI TANGGAL (BAGIAN ATAS)
// =========================================================
function renderCariTanggal() {
  const val = dom.inputCariTanggal.value;
  if (!val) {
    dom.hasilCariTanggal.innerHTML = '<p class="hint">Silakan pilih tanggal untuk melihat jadwal.</p>';
    return;
  }

  const { year, month, day } = parseIsoParts(val);
  const j = hitungJadwalTanggal(year, month, day);

  const holidayBadge = j.ketLibur
    ? `<span class="search-holiday-tag">Libur: ${escapeHtml(j.ketLibur)}</span>`
    : '';
  const kjkBadge = j.kjkLabel
    ? `<span class="search-kjk-tag">* Kelebihan Jam Kerja: ${escapeHtml(j.kjkLabel)}</span>`
    : '';

  const pill = (shiftKey, regu) => {
    const isKjk = j.kjkShifts.includes(shiftKey);
    const mark = isKjk ? '<sup class="kjk-mark">*</sup>' : '';
    const extraCls = isKjk ? ' kjk-cell' : '';
    const title = isKjk ? ' title="Kelebihan Jam Kerja (hari ke-3 di Minggu)"' : '';
    return `<span class="regu-pill ${regu}${extraCls}"${title}>${regu}${mark}</span>`;
  };

  dom.hasilCariTanggal.innerHTML = `
    <div class="search-date-title">
      <span>${j.hari}, ${j.dayNum} ${NAMA_BULAN[month - 1]} ${year}</span>
      ${holidayBadge}
      ${kjkBadge}
    </div>
    <div class="shift-cards">
      <div class="shift-card">
        <span class="shift-label">Shift 1</span>
        ${pill('shift1', j.shift1)}
      </div>
      <div class="shift-card">
        <span class="shift-label">Shift 2</span>
        ${pill('shift2', j.shift2)}
      </div>
      <div class="shift-card">
        <span class="shift-label">Shift 3</span>
        ${pill('shift3', j.shift3)}
      </div>
      <div class="shift-card">
        <span class="shift-label">Libur</span>
        <span class="regu-pill regu-libur">${j.libur}</span>
      </div>
    </div>
  `;
}

// =========================================================
// RENDER: TABEL VERTIKAL PER BULAN
// =========================================================
function buildTableRowsFragment(rows, sorotRegu) {
  const frag = document.createDocumentFragment();

  const shiftCell = (row, shiftKey) => {
    const regu = row[shiftKey];
    const isKjk = row.kjkShifts.includes(shiftKey);
    const dim = sorotRegu !== 'ALL' && sorotRegu !== regu ? ' dimmed' : '';
    const kjkCls = isKjk ? ' kjk-cell' : '';
    const title = isKjk ? ' title="Kelebihan Jam Kerja (hari ke-3 jatuh di Minggu)"' : '';
    const mark = isKjk ? '<sup class="kjk-mark">*</sup>' : '';
    return `<td class="${regu}${dim}${kjkCls}"${title}>${regu}${mark}</td>`;
  };

  for (const row of rows) {
    const tr = document.createElement('tr');
    if (row.iso === TODAY_ISO) tr.classList.add('is-today');

    const isHoliday = Boolean(row.ketLibur);
    const dimLibur = sorotRegu !== 'ALL' && sorotRegu !== row.libur ? ' dimmed' : '';

    tr.innerHTML = `
      <td class="col-tgl${isHoliday ? ' liburan' : ''}" title="${escapeHtml(row.ketLibur)}">${row.display}</td>
      <td class="col-hari${isHoliday ? ' liburan' : ''}">${row.hari}</td>
      ${shiftCell(row, 'shift1')}
      ${shiftCell(row, 'shift2')}
      ${shiftCell(row, 'shift3')}
      <td class="regu-libur${dimLibur}">${row.libur}</td>
    `;
    frag.appendChild(tr);
  }

  return frag;
}

function renderHolidayBox(container, daftarLibur) {
  container.innerHTML = '';
  if (daftarLibur.length === 0) {
    container.classList.add('empty');
    const emptyMsg = document.createElement('p');
    emptyMsg.textContent = 'Tidak ada hari libur nasional tercatat pada bulan ini.';
    container.appendChild(emptyMsg);
  } else {
    container.classList.remove('empty');
    for (const item of daftarLibur) {
      const p = document.createElement('p');
      p.textContent = `${item.tanggal} : ${item.keterangan}`;
      container.appendChild(p);
    }
  }

  const kjkNote = document.createElement('p');
  kjkNote.className = 'kjk-note';
  kjkNote.textContent = '* = Kelebihan jam kerja';
  container.appendChild(kjkNote);
}

function renderBulanan() {
  dom.selectBulan.value = String(state.bulanAktif);
  dom.inputTahunBulanan.value = String(state.tahunAktif);

  const { rows, daftarLibur } = getJadwalBulan(state.tahunAktif, state.bulanAktif);
  dom.tbodyBulanan.innerHTML = '';
  dom.tbodyBulanan.appendChild(buildTableRowsFragment(rows, state.sorotRegu));
  renderHolidayBox(dom.hariLiburBulanan, daftarLibur);
}

function geserBulan(delta) {
  let m = state.bulanAktif + delta;
  let y = state.tahunAktif;
  if (m < 1) { m = 12; y -= 1; }
  else if (m > 12) { m = 1; y += 1; }
  state.bulanAktif = m;
  state.tahunAktif = y;
  renderBulanan();
}

// =========================================================
// RENDER: HALAMAN 1 TAHUN PENUH (DENGAN ANIMASI LOADING)
// =========================================================
function renderTahunan(force = false) {
  const year = state.tahunTahunan;
  dom.inputTahunTahunan.value = String(year);

  if (!force && state.tahunanSudahRenderUntuk === year && dom.containerTahunan.children.length === 12) {
    return;
  }

  const token = ++state.renderTahunanToken;
  dom.containerTahunan.innerHTML = '';
  dom.loadingTahunan.classList.remove('hidden');
  dom.btnExportXlsx.disabled = true;
  dom.btnExportPdf.disabled = true;
  dom.loadingBar.style.width = '0%';
  dom.loadingText.textContent = `Mempersiapkan jadwal tahun ${year}...`;

  let currentMonth = 1;

  function renderNextMonth() {
    if (token !== state.renderTahunanToken) return;

    dom.loadingText.textContent = `Merender ${NAMA_BULAN[currentMonth - 1]} ${year} (${currentMonth}/12)...`;
    dom.loadingBar.style.width = `${Math.round((currentMonth / 12) * 100)}%`;

    const { rows, daftarLibur } = getJadwalBulan(year, currentMonth);

    const card = document.createElement('article');
    card.className = 'card annual-month-card';

    const title = document.createElement('h3');
    title.textContent = `${NAMA_BULAN[currentMonth - 1]} ${year}`;
    card.appendChild(title);

    const wrap = document.createElement('div');
    wrap.className = 'table-wrapper';

    const table = document.createElement('table');
    table.className = 'jadwal-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Tgl</th>
          <th>Hari</th>
          <th>Shift 1</th>
          <th>Shift 2</th>
          <th>Shift 3</th>
          <th>Libur</th>
        </tr>
      </thead>
    `;
    const tbody = document.createElement('tbody');
    tbody.appendChild(buildTableRowsFragment(rows, 'ALL'));
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);

    const holBox = document.createElement('div');
    holBox.className = 'holiday-box';
    renderHolidayBox(holBox, daftarLibur);
    card.appendChild(holBox);

    dom.containerTahunan.appendChild(card);

    currentMonth++;
    if (currentMonth <= 12) {
      setTimeout(renderNextMonth, 35);
    } else {
      state.tahunanSudahRenderUntuk = year;
      setTimeout(() => {
        if (token !== state.renderTahunanToken) return;
        dom.loadingTahunan.classList.add('hidden');
        dom.btnExportXlsx.disabled = false;
        dom.btnExportPdf.disabled = false;
      }, 150);
    }
  }

  setTimeout(renderNextMonth, 40);
}

// =========================================================
// RENDER & CRUD: CATATAN LEMBUR (localStorage)
// =========================================================
function getLemburBulanIni() {
  const prefix = `${state.tahunLembur}-${pad2(state.bulanLembur)}-`;
  return state.catatanLembur
    .filter((item) => item.tanggal.startsWith(prefix))
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}

function renderLembur() {
  dom.selectBulanLembur.value = String(state.bulanLembur);
  dom.inputTahunLembur.value = String(state.tahunLembur);

  const items = getLemburBulanIni();
  const totalJam = items.reduce((sum, item) => sum + Number(item.durasi || 0), 0);

  dom.totalCatatanLembur.textContent = String(items.length);
  dom.totalJamLembur.textContent = `${Number(totalJam.toFixed(2))} jam`;

  dom.tbodyLembur.innerHTML = '';
  if (items.length === 0) {
    dom.tbodyLembur.innerHTML = `
      <tr>
        <td colspan="5" style="padding:14px; color:#64748b;">
          Belum ada catatan lembur pada ${NAMA_BULAN[state.bulanLembur - 1]} ${state.tahunLembur}.
        </td>
      </tr>
    `;
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of items) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="col-tgl">${isoToDisplay(item.tanggal)}</td>
      <td>${escapeHtml(item.shift)}</td>
      <td><strong>${item.durasi}</strong></td>
      <td class="col-ket">${escapeHtml(item.keterangan || '-')}</td>
      <td class="col-aksi">
        <button type="button" class="btn btn-sm btn-ghost" data-edit-lembur="${item.id}">Edit</button>
        <button type="button" class="btn btn-sm btn-danger-outline" data-hapus-lembur="${item.id}">Hapus</button>
      </td>
    `;
    frag.appendChild(tr);
  }
  dom.tbodyLembur.appendChild(frag);
}

function resetFormLembur() {
  dom.editLemburId.value = '';
  dom.inputLemburTanggal.value = TODAY_ISO;
  dom.inputLemburDurasi.value = '';
  dom.selectLemburShift.value = 'Shift 1';
  dom.inputLemburKet.value = '';
  dom.btnSimpanLembur.textContent = 'Simpan Catatan';
  dom.btnBatalEditLembur.classList.add('hidden');
}

function geserBulanLembur(delta) {
  let m = state.bulanLembur + delta;
  let y = state.tahunLembur;
  if (m < 1) { m = 12; y -= 1; }
  else if (m > 12) { m = 1; y += 1; }
  state.bulanLembur = m;
  state.tahunLembur = y;
  renderLembur();
}

function exportLemburXlsx() {
  if (typeof XLSX === 'undefined') {
    alert('Library Excel (SheetJS) belum termuat. Pastikan koneksi internet aktif.');
    return;
  }

  const items = getLemburBulanIni();
  if (items.length === 0) {
    alert('Belum ada catatan lembur pada bulan ini untuk diekspor.');
    return;
  }

  const labelBulan = `${NAMA_BULAN[state.bulanLembur - 1]} ${state.tahunLembur}`;
  const totalJam = items.reduce((sum, item) => sum + Number(item.durasi || 0), 0);

  const aoa = [
    [`REKAP CATATAN LEMBUR - ${labelBulan.toUpperCase()}`],
    [],
    ['Tanggal', 'Shift', 'Durasi (Jam)', 'Keterangan'],
  ];

  for (const item of items) {
    aoa.push([
      isoToDisplay(item.tanggal),
      item.shift,
      Number(item.durasi),
      item.keterangan || '',
    ]);
  }
  aoa.push([]);
  aoa.push(['TOTAL', '', Number(totalJam.toFixed(2)), `${items.length} catatan`]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 13 }, { wch: 16 }, { wch: 14 }, { wch: 36 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Catatan Lembur');

  const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  downloadBase64(
    base64,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `Catatan_Lembur_${state.tahunLembur}_${pad2(state.bulanLembur)}.xlsx`
  );
}

// =========================================================
// EKSPOR 1 TAHUN: EXCEL (1 SHEET MEMANJANG, BASE64)
// =========================================================
function exportTahunanXlsx() {
  if (typeof XLSX === 'undefined') {
    alert('Library Excel (SheetJS) belum termuat. Pastikan koneksi internet aktif.');
    return;
  }

  const year = state.tahunTahunan;
  const aoa = [
    [`JADWAL KERJA BLOWN FILM TAHUN ${year}`],
    [],
    ['Bulan', 'Tanggal', 'Hari', 'Shift 1', 'Shift 2', 'Shift 3', 'Libur', 'Keterangan'],
  ];

  for (let m = 1; m <= 12; m++) {
    const { rows } = getJadwalBulan(year, m);
    for (const r of rows) {
      const ketParts = [];
      if (r.ketLibur) ketParts.push(r.ketLibur);
      if (r.kjkLabel) ketParts.push(`Kelebihan Jam Kerja: ${r.kjkLabel}`);

      aoa.push([
        NAMA_BULAN[m - 1],
        r.display,
        r.hari,
        r.shift1 + (r.kjkShifts.includes('shift1') ? '*' : ''),
        r.shift2 + (r.kjkShifts.includes('shift2') ? '*' : ''),
        r.shift3 + (r.kjkShifts.includes('shift3') ? '*' : ''),
        r.libur,
        ketParts.join(' | '),
      ]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 12 }, { wch: 13 }, { wch: 10 },
    { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 44 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Jadwal ${year}`);

  const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  downloadBase64(
    base64,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `Jadwal_Kerja_Blown_Film_${year}.xlsx`
  );
}

// =========================================================
// EKSPOR 1 TAHUN: PDF (BASE64)
// =========================================================
function exportTahunanPdf() {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert('Library PDF (jsPDF) belum termuat. Pastikan koneksi internet aktif.');
    return;
  }

  const year = state.tahunTahunan;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  for (let m = 1; m <= 12; m++) {
    if (m > 1) doc.addPage();

    const { rows, daftarLibur } = getJadwalBulan(year, m);

    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(`Jadwal Kerja Blown Film - ${NAMA_BULAN[m - 1]} ${year}`, 14, 14);

    const body = rows.map((r) => [
      r.display,
      r.hari,
      r.shift1 + (r.kjkShifts.includes('shift1') ? '*' : ''),
      r.shift2 + (r.kjkShifts.includes('shift2') ? '*' : ''),
      r.shift3 + (r.kjkShifts.includes('shift3') ? '*' : ''),
      r.libur,
    ]);

    doc.autoTable({
      startY: 18,
      head: [['Tanggal', 'Hari', 'Shift 1', 'Shift 2', 'Shift 3', 'Libur']],
      body,
      theme: 'grid',
      margin: { left: 14, right: 14 },
      styles: {
        fontSize: 8.5,
        cellPadding: 1.6,
        halign: 'center',
        valign: 'middle',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'left' },
      },
      didParseCell(data) {
        if (data.section !== 'body') return;
        const rowData = rows[data.row.index];

        // Tanggal & hari libur (Minggu biasa tetap hitam)
        if (data.column.index <= 1 && rowData.ketLibur) {
          data.cell.styles.textColor = [251, 51, 33];
          data.cell.styles.fontStyle = 'bold';
        }

        if (data.column.index >= 2 && data.column.index <= 4) {
          const regu = String(data.cell.raw).replace('*', '');
          if (PDF_REGU_COLORS[regu]) {
            data.cell.styles.fillColor = PDF_REGU_COLORS[regu];
            data.cell.styles.textColor = [255, 255, 255];
            data.cell.styles.fontStyle = 'bold';
          }
        }

        if (data.column.index === 5) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.textColor = [51, 65, 85];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    let yPos = doc.lastAutoTable.finalY + 6;
    doc.setFontSize(8.5);
    if (daftarLibur.length > 0) {
      doc.setTextColor(251, 51, 33);
      doc.text('Keterangan Hari Libur:', 14, yPos);
      yPos += 4.5;
      for (const item of daftarLibur) {
        if (yPos > 282) break;
        doc.text(`- ${item.tanggal} : ${item.keterangan}`, 16, yPos);
        yPos += 4.2;
      }
    } else {
      doc.setTextColor(100, 116, 139);
      doc.text('Tidak ada hari libur nasional tercatat pada bulan ini.', 14, yPos);
      yPos += 4.5;
    }

    // Legenda kelebihan jam kerja
    doc.setTextColor(146, 64, 14);
    doc.text('* = Kelebihan jam kerja / lembur (hari ke-3 jatuh di hari Minggu)', 14, yPos + 2);
  }

  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1];
  downloadBase64(base64, 'application/pdf', `Jadwal_Kerja_Blown_Film_${year}.pdf`);
}

// =========================================================
// MODAL KELOLA HARI LIBUR (libur.js + MANUAL/EXCEL)
// =========================================================
function updateBadgeLibur() {
  const total = Object.keys(getEffectiveLiburMap()).length;
  dom.badgeJumlahLibur.textContent = String(total);
  dom.jumlahLiburModal.textContent = String(total);
}

function setStatusExcel(msg, isError = false) {
  dom.statusExcel.textContent = msg;
  dom.statusExcel.classList.toggle('error', isError);
}

function renderDaftarLiburModal() {
  const keyword = dom.cariLiburModal.value.trim().toLowerCase();
  const entries = getSortedLiburEntries().filter(([iso, ket]) => {
    if (!keyword) return true;
    return (
      iso.includes(keyword) ||
      isoToDisplay(iso).includes(keyword) ||
      ket.toLowerCase().includes(keyword)
    );
  });

  dom.daftarLiburModal.innerHTML = '';
  if (entries.length === 0) {
    dom.daftarLiburModal.innerHTML = '<p class="hint">Belum ada data hari libur.</p>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const [iso, ket] of entries) {
    const isManual = Object.prototype.hasOwnProperty.call(state.liburManual, iso);
    const badgeHtml = isManual
      ? '<span class="src-badge src-manual">Manual</span>'
      : '<span class="src-badge src-bawaan">libur.js</span>';

    const actionsHtml = isManual
      ? `
        <button type="button" class="btn btn-sm btn-ghost" data-edit="${iso}">Edit</button>
        <button type="button" class="btn btn-sm btn-danger-outline" data-hapus="${iso}">Hapus</button>
      `
      : `<button type="button" class="btn btn-sm btn-ghost" data-edit="${iso}">Ubah</button>`;

    const item = document.createElement('div');
    item.className = 'libur-item';
    item.innerHTML = `
      <div class="libur-item-info">
        <span class="libur-item-date">${isoToDisplay(iso)}${badgeHtml}</span>
        <span>${escapeHtml(ket)}</span>
      </div>
      <div class="libur-item-actions">${actionsHtml}</div>
    `;
    frag.appendChild(item);
  }
  dom.daftarLiburModal.appendChild(frag);
}

function resetFormLibur() {
  dom.editTanggalAsli.value = '';
  dom.inputTanggalLibur.value = '';
  dom.inputKetLibur.value = '';
  dom.btnSimpanLibur.textContent = 'Simpan Libur';
  dom.btnBatalEdit.classList.add('hidden');
}

function refreshSemuaTampilan() {
  renderCariTanggal();
  renderBulanan();
  state.tahunanSudahRenderUntuk = null;
  if (state.activeView === 'tahunan') {
    renderTahunan(true);
  }
}

function exportLiburXlsx() {
  if (typeof XLSX === 'undefined') {
    setStatusExcel('Library Excel (SheetJS) belum termuat.', true);
    return;
  }

  const entries = getSortedLiburEntries();
  const aoa = [['Tanggal', 'Keterangan']];
  if (entries.length === 0) {
    aoa.push([`${state.tahunAktif}-01-01`, 'Tahun Baru Masehi']);
  } else {
    for (const [iso, ket] of entries) {
      aoa.push([iso, ket]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 15 }, { wch: 36 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Hari Libur');

  const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  downloadBase64(
    base64,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Daftar_Hari_Libur_Blown_Film.xlsx'
  );
  setStatusExcel('Data hari libur berhasil diekspor.');
}

function normalisasiTanggalExcel(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null;

  if (typeof rawVal === 'number' && typeof XLSX !== 'undefined' && XLSX.SSF) {
    const parsed = XLSX.SSF.parse_date_code(rawVal);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return toIsoDate(parsed.y, parsed.m, parsed.d);
    }
    return null;
  }

  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    return toIsoDate(rawVal.getFullYear(), rawVal.getMonth() + 1, rawVal.getDate());
  }

  const str = String(rawVal).trim();
  let m = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));

  m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return toIsoDate(Number(m[3]), Number(m[2]), Number(m[1]));

  return null;
}

function handleImportLiburFile(file) {
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    setStatusExcel('Library Excel (SheetJS) belum termuat.', true);
    return;
  }

  const modeEl = document.querySelector('input[name="importMode"]:checked');
  const mode = modeEl ? modeEl.value : 'merge';

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: true });

      const imported = {};
      let validCount = 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length < 2) continue;

        const firstCell = String(row[0] ?? '').trim().toLowerCase();
        if (i === 0 && (firstCell.includes('tanggal') || firstCell.includes('date'))) {
          continue;
        }

        const iso = normalisasiTanggalExcel(row[0]);
        const ket = String(row[1] ?? '').trim();
        if (iso && ket) {
          imported[iso] = ket;
          validCount++;
        }
      }

      if (validCount === 0) {
        setStatusExcel('Tidak ada baris valid ditemukan. Pastikan kolom 1 = Tanggal dan kolom 2 = Keterangan.', true);
        return;
      }

      state.liburManual = mode === 'replace' ? imported : { ...state.liburManual, ...imported };
      saveLiburManual();
      renderDaftarLiburModal();
      refreshSemuaTampilan();
      setStatusExcel(`Berhasil mengimpor ${validCount} hari libur manual.`);
    } catch (err) {
      setStatusExcel('Gagal membaca file Excel: ' + err.message, true);
    } finally {
      dom.inputImportLibur.value = '';
    }
  };
  reader.readAsArrayBuffer(file);
}

// =========================================================
// NAVIGASI SPA & MODAL HELPERS
// =========================================================
function switchView(viewName) {
  state.activeView = viewName;
  dom.navTabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === viewName);
  });
  Object.entries(dom.views).forEach(([key, el]) => {
    el.classList.toggle('active', key === viewName);
  });

  if (viewName === 'tahunan') {
    renderTahunan(false);
  } else if (viewName === 'lembur') {
    renderLembur();
  }
}

function bukaModalLibur() {
  setStatusExcel('');
  renderDaftarLiburModal();
  dom.modalLibur.classList.remove('hidden');
}

function tutupModalLibur() {
  dom.modalLibur.classList.add('hidden');
  resetFormLibur();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// =========================================================
// INISIALISASI & EVENT LISTENERS
// =========================================================
function init() {
  const monthOptions = NAMA_BULAN.map(
    (nama, idx) => `<option value="${idx + 1}">${nama}</option>`
  ).join('');
  dom.selectBulan.innerHTML = monthOptions;
  dom.selectBulanLembur.innerHTML = monthOptions;

  dom.inputCariTanggal.value = TODAY_ISO;
  dom.inputLemburTanggal.value = TODAY_ISO;
  dom.inputTahunBulanan.value = String(state.tahunAktif);
  dom.inputTahunTahunan.value = String(state.tahunTahunan);
  dom.inputTahunLembur.value = String(state.tahunLembur);

  dom.filterReguBulanan.querySelectorAll('.chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.regu === state.sorotRegu);
  });

  updateBadgeLibur();
  renderCariTanggal();
  renderBulanan();
  renderLembur();

  // Navigasi SPA
  dom.navTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  // Event Cari Tanggal
  dom.inputCariTanggal.addEventListener('change', renderCariTanggal);
  dom.btnCariHariIni.addEventListener('click', () => {
    dom.inputCariTanggal.value = TODAY_ISO;
    renderCariTanggal();
  });
  dom.btnLompatBulan.addEventListener('click', () => {
    if (!dom.inputCariTanggal.value) return;
    const { year, month } = parseIsoParts(dom.inputCariTanggal.value);
    state.tahunAktif = year;
    state.bulanAktif = month;
    renderBulanan();
    document.querySelector('.month-section').scrollIntoView({ behavior: 'smooth' });
  });

  // Event Bulanan
  dom.btnPrevBulan.addEventListener('click', () => geserBulan(-1));
  dom.btnNextBulan.addEventListener('click', () => geserBulan(1));
  dom.selectBulan.addEventListener('change', (e) => {
    state.bulanAktif = Number(e.target.value);
    renderBulanan();
  });
  dom.inputTahunBulanan.addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (val >= 2000 && val <= 2100) {
      state.tahunAktif = val;
      renderBulanan();
    }
  });
  dom.btnBulanIni.addEventListener('click', () => {
    state.bulanAktif = todayObj.getMonth() + 1;
    state.tahunAktif = todayObj.getFullYear();
    renderBulanan();
  });

  dom.filterReguBulanan.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.sorotRegu = btn.dataset.regu;
    localStorage.setItem(STORAGE_SOROT_KEY, state.sorotRegu);
    dom.filterReguBulanan.querySelectorAll('.chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.regu === state.sorotRegu);
    });
    renderBulanan();
  });

  // Event Tahunan
  dom.btnPrevTahun.addEventListener('click', () => {
    state.tahunTahunan -= 1;
    renderTahunan(true);
  });
  dom.btnNextTahun.addEventListener('click', () => {
    state.tahunTahunan += 1;
    renderTahunan(true);
  });
  dom.inputTahunTahunan.addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (val >= 2000 && val <= 2100) {
      state.tahunTahunan = val;
      renderTahunan(true);
    }
  });
  dom.btnExportXlsx.addEventListener('click', exportTahunanXlsx);
  dom.btnExportPdf.addEventListener('click', exportTahunanPdf);

  // Event Catatan Lembur
  dom.formLembur.addEventListener('submit', (e) => {
    e.preventDefault();
    const tanggal = dom.inputLemburTanggal.value;
    const durasi = Number(dom.inputLemburDurasi.value);
    const shift = dom.selectLemburShift.value;
    const keterangan = dom.inputLemburKet.value.trim();

    if (!tanggal || isNaN(durasi) || durasi <= 0) return;

    const editId = dom.editLemburId.value;
    if (editId) {
      const idx = state.catatanLembur.findIndex((x) => x.id === editId);
      if (idx !== -1) {
        state.catatanLembur[idx] = { id: editId, tanggal, shift, durasi, keterangan };
      }
    } else {
      state.catatanLembur.push({
        id: `lmb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tanggal,
        shift,
        durasi,
        keterangan,
      });
    }

    saveCatatanLembur();
    const { year, month } = parseIsoParts(tanggal);
    state.tahunLembur = year;
    state.bulanLembur = month;
    resetFormLembur();
    renderLembur();
  });

  dom.btnBatalEditLembur.addEventListener('click', resetFormLembur);
  dom.btnPrevBulanLembur.addEventListener('click', () => geserBulanLembur(-1));
  dom.btnNextBulanLembur.addEventListener('click', () => geserBulanLembur(1));
  dom.selectBulanLembur.addEventListener('change', (e) => {
    state.bulanLembur = Number(e.target.value);
    renderLembur();
  });
  dom.inputTahunLembur.addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (val >= 2000 && val <= 2100) {
      state.tahunLembur = val;
      renderLembur();
    }
  });
  dom.btnExportLemburXlsx.addEventListener('click', exportLemburXlsx);
  dom.btnHapusSemuaLembur.addEventListener('click', () => {
    if (state.catatanLembur.length === 0) return;
    if (confirm('Hapus semua catatan lembur yang tersimpan di browser ini?')) {
      state.catatanLembur = [];
      saveCatatanLembur();
      resetFormLembur();
      renderLembur();
    }
  });

  dom.tbodyLembur.addEventListener('click', (e) => {
    const btnEdit = e.target.closest('[data-edit-lembur]');
    const btnHapus = e.target.closest('[data-hapus-lembur]');

    if (btnEdit) {
      const id = btnEdit.dataset.editLembur;
      const item = state.catatanLembur.find((x) => x.id === id);
      if (!item) return;
      dom.editLemburId.value = item.id;
      dom.inputLemburTanggal.value = item.tanggal;
      dom.inputLemburDurasi.value = String(item.durasi);
      dom.selectLemburShift.value = item.shift;
      dom.inputLemburKet.value = item.keterangan;
      dom.btnSimpanLembur.textContent = 'Update Catatan';
      dom.btnBatalEditLembur.classList.remove('hidden');
      dom.formLembur.scrollIntoView({ behavior: 'smooth' });
    } else if (btnHapus) {
      const id = btnHapus.dataset.hapusLembur;
      const item = state.catatanLembur.find((x) => x.id === id);
      if (!item) return;
      if (confirm(`Hapus catatan lembur ${isoToDisplay(item.tanggal)} (${item.durasi} jam)?`)) {
        state.catatanLembur = state.catatanLembur.filter((x) => x.id !== id);
        saveCatatanLembur();
        renderLembur();
      }
    }
  });

  // Event Modal Libur
  dom.btnBukaLibur.addEventListener('click', bukaModalLibur);
  dom.btnTutupLibur.addEventListener('click', tutupModalLibur);
  dom.modalLibur.addEventListener('click', (e) => {
    if (e.target === dom.modalLibur) tutupModalLibur();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.modalLibur.classList.contains('hidden')) {
      tutupModalLibur();
    }
  });

  dom.formLibur.addEventListener('submit', (e) => {
    e.preventDefault();
    const tgl = dom.inputTanggalLibur.value;
    const ket = dom.inputKetLibur.value.trim();
    if (!tgl || !ket) return;

    const asal = dom.editTanggalAsli.value;
    if (asal && asal !== tgl && Object.prototype.hasOwnProperty.call(state.liburManual, asal)) {
      delete state.liburManual[asal];
    }

    state.liburManual[tgl] = ket;
    saveLiburManual();
    resetFormLibur();
    renderDaftarLiburModal();
    refreshSemuaTampilan();
    setStatusExcel('Hari libur manual berhasil disimpan.');
  });

  dom.btnBatalEdit.addEventListener('click', resetFormLibur);
  dom.cariLiburModal.addEventListener('input', renderDaftarLiburModal);

  dom.daftarLiburModal.addEventListener('click', (e) => {
    const btnEdit = e.target.closest('[data-edit]');
    const btnHapus = e.target.closest('[data-hapus]');

    if (btnEdit) {
      const iso = btnEdit.dataset.edit;
      const merged = getEffectiveLiburMap();
      dom.editTanggalAsli.value = iso;
      dom.inputTanggalLibur.value = iso;
      dom.inputKetLibur.value = merged[iso] || '';
      dom.btnSimpanLibur.textContent = 'Update Libur';
      dom.btnBatalEdit.classList.remove('hidden');
      dom.inputKetLibur.focus();
    } else if (btnHapus) {
      const iso = btnHapus.dataset.hapus;
      if (confirm(`Hapus perubahan manual pada ${isoToDisplay(iso)}?`)) {
        delete state.liburManual[iso];
        saveLiburManual();
        renderDaftarLiburModal();
        refreshSemuaTampilan();
      }
    }
  });

  dom.btnTriggerImport.addEventListener('click', () => dom.inputImportLibur.click());
  dom.inputImportLibur.addEventListener('change', (e) => {
    handleImportLiburFile(e.target.files[0]);
  });
  dom.btnExportLibur.addEventListener('click', exportLiburXlsx);
  dom.btnHapusSemuaLibur.addEventListener('click', () => {
    if (Object.keys(state.liburManual).length === 0) return;
    if (confirm('Hapus semua data libur manual/import? Data dari libur.js akan tetap aktif.')) {
      state.liburManual = {};
      saveLiburManual();
      renderDaftarLiburModal();
      refreshSemuaTampilan();
      setStatusExcel('Data manual direset. Data libur.js tetap aktif.');
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
