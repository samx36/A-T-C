// STATE
let rawData = [], filteredData = [];
let holdChart = null, shiftChart = null, shiftTimeChart = null;

Chart.defaults.color = '#6a85b0';
Chart.defaults.font.family = 'Cairo';

// DEBUG: Log when script loads
console.log('ATC Dashboard script loaded');

// TAB NAVIGATION
document.querySelectorAll('.sidebar nav li').forEach(li => {
  li.addEventListener('click', () => {
    const tab = li.dataset.tab;
    document.querySelectorAll('.sidebar nav li').forEach(l => l.classList.remove('active'));
    li.classList.add('active');
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.getElementById('tab-' + tab).classList.add('active');
    document.getElementById('pageTitle').textContent = tab.charAt(0).toUpperCase() + tab.slice(1);
  });
});

// UPLOAD
const fileInput = document.getElementById('fileInput');
const uploadZone = document.getElementById('uploadZone');
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', e => { e.preventDefault(); uploadZone.classList.remove('drag-over'); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
fileInput.addEventListener('change', () => { if (fileInput.files[0]) handleFile(fileInput.files[0]); });

function handleFile(file) {
  console.log('handleFile called with:', file.name);
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'csv') {
    const rdr = new FileReader();
    rdr.onload = e => {
      const bytes = new Uint8Array(e.target.result);
      const hasBOM = bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF;
      function tryDec(enc) { try { return new TextDecoder(enc, { fatal: true }).decode(bytes); } catch (e) { return null; } }
      let text = null, enc = '';
      if (hasBOM) { text = tryDec('utf-8'); enc = 'UTF-8 (BOM)'; }
      if (!text) { const u = tryDec('utf-8'); if (u && !u.includes('\uFFFD')) { text = u; enc = 'UTF-8'; } }
      if (!text) { const w = tryDec('windows-1256'); if (w) { text = w; enc = 'Windows-1256'; } }
      if (!text) { text = new TextDecoder('latin1').decode(bytes); enc = 'Latin-1'; }
      Papa.parse(text, { header: true, skipEmptyLines: true, complete: r => { console.log('Papa.parse complete, records:', r.data.length); loadData(r.data, enc); } });
    };
    rdr.readAsArrayBuffer(file);
  } else if (ext === 'xlsx' || ext === 'xls') {
    const rdr = new FileReader();
    rdr.onload = e => {
      const wb = XLSX.read(e.target.result, { type: 'array', codepage: 1256 });
      const ws = wb.Sheets[wb.SheetNames[0]];
      loadData(XLSX.utils.sheet_to_json(ws, { defval: '' }), 'Excel');
    };
    rdr.readAsArrayBuffer(file);
  } else { alert('Please upload CSV or Excel files only'); }
}

function parseMMSS(val) {
  if (!val) return null;
  const s = String(val).trim();
  const parts = s.split(':');
  if (parts.length === 2) { const m = parseInt(parts[0]) || 0, sec = parseInt(parts[1]) || 0; return m * 60 + sec; }
  const n = parseFloat(s); return isNaN(n) ? null : n * 60;
}

function fmtSec(sec) {
  if (sec == null || isNaN(sec)) return '—';
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function calcHoldMin(entry, exit) {
  if (!entry || !exit) return null;
  function toMins(t) { const p = String(t).trim().split(':'); return parseInt(p[0] || 0) * 60 + parseInt(p[1] || 0); }
  let diff = toMins(exit) - toMins(entry);
  if (diff < 0) diff += 24 * 60;
  return Math.round(diff);
}

function loadData(data, encoding) {
  console.log('loadData called with', data.length, 'records');
  try {
  rawData = data.map(r => {
    const dt = r.datetime || '';
    const perfSec = parseMMSS(r.performance_mm_ss || '');
    const ftype = (r.flight_type || '').toString().trim().toLowerCase();
    return {
      datetime: dt, date: dt ? dt.split(' ')[0] : '',
      hour: dt ? parseInt((dt.split(' ')[1] || '00').split(':')[0]) : 0,
      controller: r.controller_name || '',
      workHours: parseFloat(r.work_hours || 0),
      totalFlights: parseInt(r.total_flights || 0),
      shift: r.shift || '',
      callsign: r.flight_callsign || '',
      flightType: ftype,
      isArr: ftype === 'arrival' || ftype === 'arr',
      isDep: ftype === 'departure' || ftype === 'dep',
      originDest: r.origin_dest || '',
      timeAt80: r.time_at_80nm || '',
      perfSec,
      holdEntry: r.hold_entry_time || '',
      holdExit: r.hold_exit_time || '',
      holdMin: calcHoldMin(r.hold_entry_time || '', r.hold_exit_time || ''),
    };
  });

  const ctrls = [...new Set(rawData.map(r => r.controller).filter(Boolean))].sort();
  const sel = document.getElementById('fController');
  sel.innerHTML = '<option value="">All Controllers</option>' + ctrls.map(c => `<option value="${c}">${c}</option>`).join('');

  const dates = rawData.map(r => r.date).filter(Boolean).sort();
  if (dates.length) {
    document.getElementById('dataRangeLabel').textContent = `${dates[0]} ← ${dates[dates.length - 1]}`;
    document.getElementById('fDate').value = dates[0];
    document.getElementById('fDate').min = dates[0];
    document.getElementById('fDate').max = dates[dates.length - 1];
  }

  document.getElementById('uploadPrompt').style.display = 'none';
  document.getElementById('uploadSuccess').classList.add('show');
  document.getElementById('uploadMsg').textContent = `✅ Loaded ${rawData.length} records — ${encoding}`;
  document.getElementById('encodingMsg').textContent = encoding.includes('BOM') || encoding === 'UTF-8' ? '🟢 Perfect encoding' : '🔵 ' + encoding;
  uploadZone.classList.add('has-data');
  filteredData = [...rawData];
  renderAll();
  } catch(e) { console.error('loadData error:', e); alert('Error loading data: ' + e.message); }
}

function resetData() {
  rawData = []; filteredData = [];
  document.getElementById('uploadPrompt').style.display = 'block';
  document.getElementById('uploadSuccess').classList.remove('show');
  uploadZone.classList.remove('has-data');
  document.getElementById('dataRangeLabel').textContent = 'No data';
  fileInput.value = '';
}

function applyFilter() {
  const date = document.getElementById('fDate').value;
  const tFrom = parseInt(document.getElementById('fTimeFrom').value.split(':')[0]);
  const tTo = parseInt(document.getElementById('fTimeTo').value.split(':')[0]);
  const shift = document.getElementById('fShift').value;
  const ctrl = document.getElementById('fController').value;

  filteredData = rawData.filter(r => {
    if (date && r.date !== date) return false;
    if (r.hour < tFrom || r.hour > tTo) return false;
    if (shift && r.shift !== shift) return false;
    if (ctrl && r.controller !== ctrl) return false;
    return true;
  });
  renderAll();
}

function getThr() {
  return {
    excArr: parseMMSS(document.getElementById('thrExcArr')?.value) || 1080,
    goodArr: parseMMSS(document.getElementById('thrGoodArr')?.value) || 1320,
    excDep: parseMMSS(document.getElementById('thrExcDep')?.value) || 900,
    goodDep: parseMMSS(document.getElementById('thrGoodDep')?.value) || 1140,
  };
}

function perfLabel(sec, isArr) {
  if (sec == null) return null;
  const t = getThr();
  const exc = isArr ? t.excArr : t.excDep;
  const good = isArr ? t.goodArr : t.goodDep;
  if (sec < exc) return 'exc';
  if (sec < good) return 'good';
  return 'low';
}

function perfBadge(sec, isArr) {
  const lbl = perfLabel(sec, isArr);
  if (!lbl) return '—';
  const map = { exc: ['perf-exc', '🌟 Excellent'], good: ['perf-good', '✅ Good'], low: ['perf-low', '⚠️ Low'] };
  return `<span class="perf-score ${map[lbl][0]}">${map[lbl][1]} ${fmtSec(sec)}</span>`;
}

function avg(arr) { return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0; }

function renderAll() {
  console.log('renderAll called, filteredData length:', filteredData.length);
  try {
  const d = filteredData;
  if (!d.length) {
    ['kArr', 'kDep', 'kAvgArr', 'kAvgDep', 'kLow', 'kHold'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = '—'; });
    return;
  }
  const t = getThr();

  // Build controller map
  const ctrlMap = {};
  d.forEach(r => {
    if (!r.controller) return;
    if (!ctrlMap[r.controller]) ctrlMap[r.controller] = { hours: 0, totalFlights: 0, shift: '', arrPerf: [], depPerf: [], arrCount: 0, depCount: 0 };
    const c = ctrlMap[r.controller];
    c.hours = Math.max(c.hours, r.workHours);
    if (r.totalFlights) c.totalFlights = r.totalFlights;
    if (r.shift) c.shift = r.shift;
    if (r.isArr && r.perfSec != null) { c.arrPerf.push(r.perfSec); c.arrCount++; }
    if (r.isDep && r.perfSec != null) { c.depPerf.push(r.perfSec); c.depCount++; }
  });

  const ctrlList = Object.entries(ctrlMap).map(([name, v]) => ({
    name, hours: v.hours, totalFlights: v.totalFlights, shift: v.shift,
    avgArr: v.arrPerf.length ? avg(v.arrPerf) : null,
    avgDep: v.depPerf.length ? avg(v.depPerf) : null,
    arrCount: v.arrCount, depCount: v.depCount,
  })).sort((a, b) => (a.avgArr || 999) - (b.avgArr || 999));

  // Flights
  const flights = d.filter(r => r.callsign && (r.isArr || r.isDep));
  const arrivals = flights.filter(r => r.isArr);
  const departures = flights.filter(r => r.isDep);
  const uniqArr = [...new Map(arrivals.map(r => [r.callsign, r])).values()];
  const uniqDep = [...new Map(departures.map(r => [r.callsign, r])).values()];

  const arrPerf = uniqArr.map(r => r.perfSec).filter(v => v != null);
  const depPerf = uniqDep.map(r => r.perfSec).filter(v => v != null);
  const avgArr = arrPerf.length ? avg(arrPerf) : null;
  const avgDep = depPerf.length ? avg(depPerf) : null;
  const allFlights = [...uniqArr, ...uniqDep];
  const lowCount = allFlights.filter(r => perfLabel(r.perfSec, r.isArr) === 'low').length;
  const excCount = allFlights.filter(r => perfLabel(r.perfSec, r.isArr) === 'exc').length;
  const goodCount = allFlights.filter(r => perfLabel(r.perfSec, r.isArr) === 'good').length;

  // KPIs
  document.getElementById('kArr').textContent = uniqArr.length;
  document.getElementById('kArrSub').textContent = arrPerf.length ? `${arrPerf.length} rated` : '';
  document.getElementById('kDep').textContent = uniqDep.length;
  document.getElementById('kDepSub').textContent = depPerf.length ? `${depPerf.length} rated` : '';
  document.getElementById('kAvgArr').textContent = avgArr != null ? fmtSec(avgArr) : '—';
  document.getElementById('kAvgDep').textContent = avgDep != null ? fmtSec(avgDep) : '—';
  document.getElementById('kLow').textContent = lowCount;
  document.getElementById('kHold').textContent = d.filter(r => r.holdEntry).length;

  // Summary
  document.getElementById('sTotal').textContent = allFlights.length;
  document.getElementById('sArr').textContent = uniqArr.length;
  document.getElementById('sDep').textContent = uniqDep.length;
  document.getElementById('sExc').textContent = excCount;
  document.getElementById('sGood').textContent = goodCount;
  document.getElementById('sLow').textContent = lowCount;

  // Top 5
  renderTop5(ctrlList, t);

  // Controllers Tab
  renderControllers(ctrlList, t);

  // Flights Tab
  renderFlightsTab(uniqArr, uniqDep);

  // Holding Tab
  renderHolding(d);

  // Shift Performance Tab
  renderShiftPerformance(d);
  } catch(e) { console.error('renderAll error:', e); }
}

function renderTop5(ctrlList, t) {
  const top5 = ctrlList.slice(0, 5);
  document.getElementById('topControllersList').innerHTML = top5.length ? `<div class="top5-grid">${top5.map((c, i) => {
    const overallPerf = (c.avgArr != null && c.avgDep != null) ? avg([c.avgArr, c.avgDep]) : (c.avgArr != null ? c.avgArr : c.avgDep);
    const rank = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`;
    const perfColor = overallPerf != null ? (overallPerf < t.goodArr ? 'var(--color-success)' : 'var(--color-danger)') : 'var(--text-dim)';
    return `
    <div class="top5-card" style="border-top-color:${i === 0 ? 'var(--color-purple)' : i === 1 ? 'var(--color-accent)' : i === 2 ? 'var(--color-success)' : 'var(--color-warning)'}">
      <div class="top5-rank">${rank}</div>
      <div class="top5-info">
        <div class="top5-name">${c.name}</div>
        <div class="top5-shift">Shift ${c.shift || 'N/A'}</div>
      </div>
      <div class="top5-stats">
        <div class="top5-stat">
          <div class="top5-stat-val" style="color:var(--color-accent)">${c.arrCount}</div>
          <div class="top5-stat-lbl">Arrivals</div>
        </div>
        <div class="top5-stat">
          <div class="top5-stat-val" style="color:var(--color-success)">${c.depCount}</div>
          <div class="top5-stat-lbl">Departures</div>
        </div>
        <div class="top5-stat">
          <div class="top5-stat-val" style="color:${perfColor}">${overallPerf != null ? fmtSec(overallPerf) : '—'}</div>
          <div class="top5-stat-lbl">Avg Perf</div>
        </div>
      </div>
    </div>`;}).join('')}</div>` : '<div class="no-data">Upload a file to see top performers</div>';
}

function renderControllers(ctrlList, t) {
  document.getElementById('controllersTable').innerHTML = ctrlList.length ? `<table>
    <thead><tr><th>Controller</th><th>Shift</th><th>Arrivals</th><th>Avg Arrival</th><th>Departures</th><th>Avg Departure</th><th>Hours</th></tr></thead>
    <tbody>${ctrlList.map(c => `<tr>
      <td class="name">${c.name}</td>
      <td><span class="badge b-arr">Shift ${c.shift || 'N/A'}</span></td>
      <td style="font-weight:800;color:var(--color-accent)">${c.arrCount}</td>
      <td>${c.avgArr != null ? perfBadge(c.avgArr, true) : '—'}</td>
      <td style="font-weight:800;color:var(--color-success)">${c.depCount}</td>
      <td>${c.avgDep != null ? perfBadge(c.avgDep, false) : '—'}</td>
      <td>${c.hours.toFixed(1)}</td>
    </tr>`).join('')}</tbody></table>` : '<div class="no-data">No data</div>';

  const maxPerf = Math.max(...ctrlList.map(c => c.avgArr || c.avgDep || 0), t.goodArr) || 1;
  document.getElementById('perfBars').innerHTML = ctrlList.map(c => {
    const val = c.avgArr != null ? c.avgArr : c.avgDep;
    if (val == null) return '';
    const lbl = perfLabel(val, c.avgArr != null);
    const color = lbl === 'exc' ? 'linear-gradient(90deg,#7b2ff7,#c56aff)' : lbl === 'good' ? 'linear-gradient(90deg,#00c853,#00e676)' : 'linear-gradient(90deg,#b71c1c,#ff5252)';
    return `<div class="comp-row"><div class="comp-hdr"><span class="comp-name">${c.name}</span><span style="font-weight:800;color:${lbl === 'exc' ? 'var(--color-purple)' : lbl === 'good' ? 'var(--color-success)' : 'var(--color-danger)'}">${fmtSec(val)}</span></div><div class="comp-bar"><div class="comp-fill" style="width:${Math.min((val / maxPerf) * 100, 100)}%;background:${color}"></div></div></div>`;
  }).join('');

  document.getElementById('ctrlProfiles').innerHTML = ctrlList.map(c => {
    const arrColor = c.avgArr != null ? (perfLabel(c.avgArr, true) === 'exc' ? 'var(--color-purple)' : perfLabel(c.avgArr, true) === 'good' ? 'var(--color-success)' : 'var(--color-danger)') : 'var(--text-dim)';
    const depColor = c.avgDep != null ? (perfLabel(c.avgDep, false) === 'exc' ? 'var(--color-purple)' : perfLabel(c.avgDep, false) === 'good' ? 'var(--color-success)' : 'var(--color-danger)') : 'var(--text-dim)';
    return `<div class="ctrl-profile"><div class="ctrl-profile-name">${c.name} <span class="badge b-arr badge-small">Shift ${c.shift || 'N/A'}</span></div><div class="ctrl-stats"><div class="ctrl-stat"><div class="ctrl-stat-val" style="color:var(--color-accent)">${c.arrCount}</div><div class="ctrl-stat-lbl">Arrivals</div></div><div class="ctrl-stat"><div class="ctrl-stat-val" style="color:${arrColor}">${c.avgArr != null ? fmtSec(c.avgArr) : '—'}</div><div class="ctrl-stat-lbl">Avg Arr</div></div><div class="ctrl-stat"><div class="ctrl-stat-val" style="color:var(--color-success)">${c.depCount}</div><div class="ctrl-stat-lbl">Departures</div></div><div class="ctrl-stat"><div class="ctrl-stat-val" style="color:${depColor}">${c.avgDep != null ? fmtSec(c.avgDep) : '—'}</div><div class="ctrl-stat-lbl">Avg Dep</div></div><div class="ctrl-stat"><div class="ctrl-stat-val" style="color:var(--color-warning)">${c.hours.toFixed(1)}</div><div class="ctrl-stat-lbl">Hours</div></div></div></div>`;
  }).join('');
}

function renderFlightsTab(uniqArr, uniqDep) {
  document.getElementById('flightsArrList').innerHTML = uniqArr.length ? uniqArr.map(f => `
    <div class="flt-row">
      <div><div class="callsign">${f.callsign}</div><div class="flt-info">${f.originDest} · ${f.controller}</div></div>
      <div>${f.timeAt80 || '—'}</div>
      <div>${f.perfSec != null ? perfBadge(f.perfSec, true) : '—'}</div>
    </div>`).join('') : '<div class="no-data">No arrivals</div>';

  document.getElementById('flightsDepList').innerHTML = uniqDep.length ? uniqDep.map(f => `
    <div class="flt-row">
      <div><div class="callsign dep">${f.callsign}</div><div class="flt-info">${f.originDest} · ${f.controller}</div></div>
      <div>${f.timeAt80 || '—'}</div>
      <div>${f.perfSec != null ? perfBadge(f.perfSec, false) : '—'}</div>
    </div>`).join('') : '<div class="no-data">No departures</div>';

  const allF = [...uniqArr, ...uniqDep].filter(r => r.perfSec != null).sort((a, b) => b.perfSec - a.perfSec).slice(0, 10);
  document.getElementById('worstPerf').innerHTML = allF.length ? `<table>
    <thead><tr><th>Flight</th><th>Type</th><th>Controller</th><th>Perf Time</th></tr></thead>
    <tbody>${allF.map(r => `<tr>
      <td class="callsign" style="font-size:11px;color:${r.isArr ? 'var(--color-accent)' : 'var(--color-success)'}">${r.callsign}</td>
      <td><span class="badge ${r.isArr ? 'b-arr' : 'b-dep'}">${r.isArr ? 'Arrival' : 'Departure'}</span></td>
      <td>${r.controller}</td>
      <td>${perfBadge(r.perfSec, r.isArr)}</td>
    </tr>`).join('')}</tbody></table>` : '<div class="no-data">No data</div>';
}

function renderHolding(d) {
  const holdFlights = [...new Map(d.filter(r => r.callsign && r.isArr && r.holdEntry).map(r => [r.callsign, r])).values()];
  const holdMins = holdFlights.map(r => r.holdMin).filter(v => v != null);
  const avgHold = holdMins.length ? avg(holdMins) : null;
  const maxHold = holdMins.length ? Math.max(...holdMins) : null;

  document.getElementById('hTotal').textContent = holdFlights.length;
  document.getElementById('hAvg').textContent = avgHold != null ? avgHold.toFixed(0) + ' min' : '—';
  document.getElementById('hMax').textContent = maxHold != null ? maxHold + ' min' : '—';

  function holdBadge(mins) {
    if (mins == null) return '—';
    const cls = mins <= 5 ? 'b-ok' : mins <= 15 ? 'b-warn' : 'b-late';
    return `<span class="badge ${cls}">${mins} min</span>`;
  }

  holdFlights.sort((a, b) => (b.holdMin || 0) - (a.holdMin || 0));
  document.getElementById('holdList').innerHTML = holdFlights.length ? `<table>
    <thead><tr><th>Flight</th><th>Destination</th><th>Controller</th><th>Entry</th><th>Exit</th><th>Duration</th></tr></thead>
    <tbody>${holdFlights.map(f => `<tr>
      <td class="callsign" style="font-size:11px">${f.callsign}</td>
      <td>${f.originDest}</td>
      <td>${f.controller}</td>
      <td style="color:var(--color-accent);font-weight:700">${f.holdEntry}</td>
      <td style="color:var(--color-warning);font-weight:700">${f.holdExit}</td>
      <td>${holdBadge(f.holdMin)}</td>
    </tr>`).join('')}</tbody></table>` : '<div class="no-data">No holding data</div>';

  const holdByCtrl = {};
  holdFlights.forEach(f => {
    if (!f.controller) return;
    if (!holdByCtrl[f.controller]) holdByCtrl[f.controller] = { count: 0, totalMin: 0 };
    holdByCtrl[f.controller].count++;
    holdByCtrl[f.controller].totalMin += f.holdMin || 0;
  });
  document.getElementById('holdCtrlSummary').innerHTML = Object.entries(holdByCtrl).map(([name, v]) => `
    <div class="comp-row"><div class="comp-hdr"><span class="comp-name">${name}</span><span style="font-weight:800;color:var(--color-accent)">${v.count} flights · ${(v.totalMin / v.count).toFixed(0)} min</span></div><div class="comp-bar"><div class="comp-fill" style="width:${Math.min((v.totalMin / v.count) / 30 * 100, 100)}%;background:linear-gradient(90deg,#006064,#00e5ff)"></div></div></div>`).join('');

  renderHoldChart(holdFlights);
}

function renderHoldChart(holdFlights) {
  try {
  if (holdChart) holdChart.destroy();
  if (!holdFlights.length) return;
  const buckets = { '1-5 min': 0, '6-10 min': 0, '11-20 min': 0, '20+ min': 0 };
  holdFlights.forEach(f => { const m = f.holdMin || 0; if (m <= 5) buckets['1-5 min']++; else if (m <= 10) buckets['6-10 min']++; else if (m <= 20) buckets['11-20 min']++; else buckets['20+ min']++; });
  holdChart = new Chart(document.getElementById('holdChart'), {
    type: 'doughnut',
    data: { labels: Object.keys(buckets), datasets: [{ data: Object.values(buckets), backgroundColor: ['rgba(0,230,118,.7)', 'rgba(255,171,64,.7)', 'rgba(255,82,82,.7)', 'rgba(197,106,255,.7)'], borderColor: ['#00e676', '#ffab40', '#ff5252', '#c56aff'], borderWidth: 1 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { color: '#6a85b0', font: { size: 9 } } } } }
  });
  } catch(e) { console.error('renderHoldChart error:', e); }
}

function renderShiftPerformance(d) {
  try {
  const shifts = ['A', 'B', 'C', 'D', 'E'];
  const shiftColors = ['#00bcd4', '#00e676', '#ffab40', '#ff5252', '#c56aff'];
  const shiftMap = {};
  shifts.forEach(s => { shiftMap[s] = { arrPerf: [], depPerf: [], arrCount: 0, depCount: 0, controllers: new Set() }; });

  d.forEach(r => {
    if (!r.shift || !shiftMap[r.shift]) return;
    const s = shiftMap[r.shift];
    if (r.controller) s.controllers.add(r.controller);
    if (r.isArr && r.perfSec != null) { s.arrPerf.push(r.perfSec); s.arrCount++; }
    if (r.isDep && r.perfSec != null) { s.depPerf.push(r.perfSec); s.depCount++; }
  });

  shifts.forEach((s, i) => {
    const data = shiftMap[s];
    const allPerf = [...data.arrPerf, ...data.depPerf];
    const avgVal = allPerf.length ? avg(allPerf) / 60 : null;
    document.getElementById('sh' + s).textContent = avgVal != null ? avgVal.toFixed(1) + 'm' : '—';
    document.getElementById('sh' + s).style.color = shiftColors[i];
  });

  const shiftData = shifts.map(s => {
    const data = shiftMap[s];
    return {
      shift: s,
      avgArr: data.arrPerf.length ? avg(data.arrPerf) / 60 : null,
      avgDep: data.depPerf.length ? avg(data.depPerf) / 60 : null,
      totalFlights: data.arrCount + data.depCount,
      controllers: data.controllers.size
    };
  });

  if (shiftChart) shiftChart.destroy();
  shiftChart = new Chart(document.getElementById('shiftChart'), {
    type: 'bar',
    data: {
      labels: shifts,
      datasets: [
        { label: 'Arrival', data: shiftData.map(s => s.avgArr), backgroundColor: 'rgba(0,188,212,.7)', borderRadius: 5 },
        { label: 'Departure', data: shiftData.map(s => s.avgDep), backgroundColor: 'rgba(0,230,118,.6)', borderRadius: 5 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#6a85b0' } } }, scales: { y: { ticks: { color: '#6a85b0', callback: v => v + 'min' }, grid: { color: 'rgba(22,42,80,.5)' } }, x: { ticks: { color: '#6a85b0' }, grid: { color: 'rgba(22,42,80,.5)' } } } }
  });

  if (shiftTimeChart) shiftTimeChart.destroy();
  const hours = [...new Set(d.map(r => r.hour))].sort((a, b) => a - b);
  const datasets = shifts.map((s, i) => ({
    label: 'Shift ' + s,
    data: hours.map(h => {
      const rows = d.filter(r => r.hour === h && r.shift === s && r.perfSec != null);
      return rows.length ? avg(rows.map(r => r.perfSec)) / 60 : null;
    }),
    borderColor: shiftColors[i],
    tension: .4,
    fill: false
  }));
  shiftTimeChart = new Chart(document.getElementById('shiftTimeChart'), {
    type: 'line',
    data: { labels: hours.map(h => h + ':00'), datasets },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#6a85b0' } } }, scales: { y: { ticks: { color: '#6a85b0', callback: v => v + 'min' }, grid: { color: 'rgba(22,42,80,.5)' } }, x: { ticks: { color: '#6a85b0' }, grid: { color: 'rgba(22,42,80,.5)' } } } }
  });

  document.getElementById('shiftDetails').innerHTML = `<table>
    <thead><tr><th>Shift</th><th>Arrivals</th><th>Avg Arrival</th><th>Departures</th><th>Avg Departure</th><th>Controllers</th><th>Total</th></tr></thead>
    <tbody>${shiftData.map((s, i) => `<tr>
      <td><span class="badge" style="background:rgba(${i === 0 ? '0,188,212' : i === 1 ? '0,230,118' : i === 2 ? '255,171,64' : i === 3 ? '255,82,82' : '197,106,255'},.15);color:${shiftColors[i]}">Shift ${s.shift}</span></td>
      <td>${shiftMap[s.shift].arrCount}</td>
      <td>${s.avgArr != null ? s.avgArr.toFixed(1) + ' min' : '—'}</td>
      <td>${shiftMap[s.shift].depCount}</td>
      <td>${s.avgDep != null ? s.avgDep.toFixed(1) + ' min' : '—'}</td>
      <td>${s.controllers}</td>
      <td><strong>${s.totalFlights}</strong></td>
    </tr>`).join('')}</tbody></table>`;
  } catch(e) { console.error('renderShiftPerformance error:', e); }
}
