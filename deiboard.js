var editingList = [], dragSrcEl = null, lastWeekMap = {}, historyStatsMap = {}, cachedHistoryDate = null;
var calcViewMode = 'songs', calcResults = {songs: [], albums: [], artists: []};

function getNextFriday() {
var d = new Date();
d.setDate(d.getDate() + ((5 + 7 - d.getDay()) % 7));
return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

function makeSongKey(t, a) { return t + '|' + a; }
function artistMatches(fullArtist, name) {
if (!fullArtist) return false;
var n = name.toLowerCase().trim();
var parts = fullArtist.split(/\s*&\s*/);
for (var i = 0; i < parts.length; i++) {
if (parts[i].trim().toLowerCase() === n) return true;
}
return false;
}



function getLastDate(d) {
var keys = Object.keys(db.charts).sort().reverse();
for (var i = 0; i < keys.length; i++) { if (keys[i] < d) return keys[i]; }
return null;
}

// Billboard 分层计分算法
function getPoints(rank) {
    if (rank > 50) return 0;
    if (rank <= 10) {
        // 1:36000, 2:24000, diff=12000; 3:22800(diff=1200); 4:21600(diff=1200) ... 10:15600
        var topScores = [36000,24000,22800,21600,20400,19440,18480,17520,16560,15600];
        return topScores[rank - 1];
    }
    if (rank <= 20) { return 6960 - (rank - 11) * 240; }
    if (rank <= 30) { return 4620 - (rank - 21) * 180; }
    if (rank <= 40) { return 2880 - (rank - 31) * 120; }
    return 1740 - (rank - 41) * 60; // 41-50
}

function loadEditorData() {
var date = document.getElementById('editor-date').value;
if (!date) { alert('请选择日期'); return; }
for(const n of Object.keys(draftReleases))delete draftReleases[n]
prepareComparisonData(date); editingList = [];
if (db.charts[date]) { editingList = JSON.parse(JSON.stringify(db.charts[date])); }
else { var ld = getLastDate(date); if (ld) editingList = JSON.parse(JSON.stringify(db.charts[ld])); }
var size = parseInt(db.settings.size) || 50;
while (editingList.length < size) editingList.push({title: '', artist: '', album: ''});
renderEditor(); renderReentry(date); draftDate=date; dirty=false; updateBanner();
}

function prepareComparisonData(cd) {
lastWeekMap = {}; historyStatsMap = {};
var ld = getLastDate(cd);
if (ld && db.charts[ld]) {
for (var i = 0; i < db.charts[ld].length; i++)
lastWeekMap[makeSongKey(db.charts[ld][i].title, db.charts[ld][i].artist)] = db.charts[ld][i];
}
var dates = Object.keys(db.charts);
for (var di = 0; di < dates.length; di++) {
var d = dates[di]; if (d >= cd) continue;
for (var si = 0; si < db.charts[d].length; si++) {
var s = db.charts[d][si]; var k = makeSongKey(s.title, s.artist);
if (!historyStatsMap[k]) historyStatsMap[k] = {peak: 100, weeks: 0, exists: true};
historyStatsMap[k].weeks += 1;
if (s.rank < historyStatsMap[k].peak) historyStatsMap[k].peak = s.rank;
}}}

function calculateRealTimeStats(t, a, cr) {
if (!t) return {html: '', raw: {}};
var k = makeSongKey(t, a); var lw = lastWeekMap[k]; var h = historyStatsMap[k];
var st = 'New', sc = 'status-new', w = 1, pk = cr;
if (lw) {
var d1 = lw.rank - cr;
if (d1 > 0) { st = '⬆️ ' + d1; sc = 'status-up'; }
else if (d1 < 0) { st = '⬇️ ' + Math.abs(d1); sc = 'status-down'; }
else { st = '↔️'; sc = 'status-same'; }
if (h) { w = h.weeks + 1; pk = Math.min(cr, h.peak); }
} else {
if (h && h.exists) { st = 'Re-entry'; sc = 'status-re'; w = h.weeks + 1; pk = Math.min(cr, h.peak); }
}
var html = '<div class="stat-line-1">'+badge(st)+'</div>';
html += '<div class="stat-line-2"><span>' + w + ' 周</span><span>最高 ' + pk + '</span></div>';
return {html: html, raw: {weeks: w, peak: pk, status: st}};
}

function renderEditor() {
var c = document.getElementById('editor-list'); c.innerHTML = '';
var count = 0;
for (var i = 0; i < editingList.length; i++) { if (editingList[i].title) count++; }
document.getElementById('count-display').innerText = count;
for (var i = 0; i < editingList.length; i++) {
var s = editingList[i]; var r = i + 1;
var st = calculateRealTimeStats(s.title, s.artist, r);
if (s.title) s._computed = st.raw;
if (!s.album) s.album = '';
var akey = makeSongKey(s.title, s.artist);
if (db.albums[akey] && !s.album) s.album = db.albums[akey];
var row = document.createElement('div');
row.className = 'editor-row'; row.draggable = true; row.dataset.index = i;
var tv = escHtml(s.title || ''); var av = escHtml(s.artist || ''); var alv = escHtml(editorAlbum(s));
row.innerHTML = '<div class="col-drag">' + icon('drag') + '</div>' +
'<div class="col-rank"><input type="number" value="' + r + '" onchange="manualRankChange(' + i + ',this.value)"></div>' +
coverButton(i,s) + '<div class="col-inputs">' +
'<input type="text" id="title-' + i + '" placeholder="歌名" value="' + tv + '" oninput="updateRow(' + i + ',\'title\',this.value)" onkeydown="handleKeyNav(event,' + i + ',\'title\')">' +
'<input type="text" id="artist-' + i + '" placeholder="歌手" value="' + av + '" oninput="updateRowArtist(' + i + ',this.value)" onkeydown="handleKeyNav(event,' + i + ',\'artist\')" onfocus="showAlbumSuggest(' + i + ')" onblur="hideAlbumSuggest(' + i + ')">' +
'</div>' +
'<div class="col-album"><input type="text" id="album-' + i + '" placeholder="专辑" value="' + alv + '" onkeydown="handleKeyNav(event,' + i + ',\'album\')" oninput="updateRow(' + i + ',\'album\',this.value)" onfocus="showAlbumSuggest(' + i + ')" onblur="hideAlbumSuggest(' + i + ')"><div class="album-suggest" id="album-suggest-' + i + '"></div></div>' +
'<div class="col-stats" id="stats-' + i + '">' + st.html + '</div>' +
'<div class="col-action"><button class="btn-icon" aria-label="移除该单曲" onclick="deleteSong(' + i + ')">' + icon('x') + '</button></div>';
row.querySelectorAll('input').forEach((inp,j)=>{inp.setAttribute('aria-label','第 '+r+' 首 · '+['排名','歌名','艺人','所属发行'][j]);inp.title=inp.value})
row.addEventListener('dragstart', function(e) { dragSrcEl = this; e.dataTransfer.effectAllowed = 'move'; this.classList.add('dragging'); });
row.addEventListener('dragover', function(e) { e.preventDefault(); this.classList.add('over'); });
row.addEventListener('dragleave',function(e){if(!this.contains(e.relatedTarget))this.classList.remove('over')});
row.addEventListener('dragenter', function(e) { e.preventDefault(); });
row.addEventListener('drop', handleDrop);
row.addEventListener('dragend', function() { this.classList.remove('dragging');document.querySelectorAll('.editor-row.over').forEach(el=>el.classList.remove('over')); });
c.appendChild(row);
} updateBanner(); }

function updateRow(i, f, v) {
const item=editingList[i], oldKey=keyOf(item)
const auto=!item.album||item.album===db.albums[oldKey]||item.album===release(item,+draftDate.slice(0,4))
item[f]=v
if(f!=='album'&&auto){item.album=db.albums[keyOf(item)]||'';$('album-'+i).value=editorAlbum(item)}
touchEditor(i);
var st = calculateRealTimeStats(editingList[i].title, editingList[i].artist, i + 1);
document.getElementById('stats-' + i).innerHTML = st.html;
editingList[i]._computed = st.raw;
var count = 0;
for (var j = 0; j < editingList.length; j++) { if (editingList[j].title) count++; }
document.getElementById('count-display').innerText = count;
}

function updateRowArtist(i, v) { updateRow(i, 'artist', v); showAlbumSuggest(i); }

function getArtistAlbums(artistName) {
var albums = {}; var an = artistName.toLowerCase().trim();
var ak = Object.keys(db.albums);
for (var i = 0; i < ak.length; i++) {
var parts = ak[i].split('|');
if (parts.length >= 2 && parts[1].toLowerCase().indexOf(an) >= 0) {
var al = db.albums[ak[i]]; if (al && al !== 'Single') albums[al] = true;
}}
return Object.keys(albums).sort();
}

function showAlbumSuggest(i) {
var ai = editingList[i]; if (!ai || !ai.artist) return;
var box = document.getElementById('album-suggest-' + i); if (!box) return;
var albums = getArtistAlbums(ai.artist);
if (albums.length === 0) { box.style.display = 'none'; return; }
box.innerHTML = '';
for (var j = 0; j < albums.length; j++) {
var al = albums[j]; var div = document.createElement('div');
div.className = 'album-suggest-item'; div.innerText = al;
div.onmousedown = (function(album, idx) {
return function(e) { e.preventDefault();
editingList[idx].album = album; touchEditor(idx);
var inp = document.getElementById('album-' + idx); if (inp) inp.value = album;
var b = document.getElementById('album-suggest-' + idx); if (b) b.style.display = 'none';
};})(al, i);
box.appendChild(div);
}
box.style.display = 'block';
}

function hideAlbumSuggest(i) {
setTimeout(function() { var box = document.getElementById('album-suggest-' + i); if (box) box.style.display = 'none'; }, 200);
}

function manualRankChange(ci, nv) {
var nr = parseInt(nv); if (isNaN(nr) || nr < 1) { renderEditor(); return; }
if (nr > editingList.length) nr = editingList.length;
var ti = nr - 1; if (ti === ci) return;
rearrange(()=>editingList.splice(ti,0,editingList.splice(ci,1)[0]));
}

function handleDrop(e) {
e.preventDefault();e.stopPropagation();this.classList.remove('over'); if (dragSrcEl&&dragSrcEl !== this) {
var si = parseInt(dragSrcEl.dataset.index); var ti = parseInt(this.dataset.index);
rearrange(()=>editingList.splice(ti,0,editingList.splice(si,1)[0]));
} return false;
}

function handleKeyNav(e, i, f) {
var m = editingList.length - 1;
if(e.isComposing)return;if (e.key === 'Enter') { e.preventDefault();
if (f === 'title') document.getElementById('artist-' + i).focus();
else if (f === 'artist') document.getElementById('album-' + i).focus();
else if (i < m) document.getElementById('title-' + (i + 1)).focus();
}
if (e.key === 'ArrowDown' && i < m) document.getElementById(f + '-' + (i + 1)).focus();
if (e.key === 'ArrowUp' && i > 0) document.getElementById(f + '-' + (i - 1)).focus();
if (e.key === 'ArrowRight' && f === 'title') { e.preventDefault(); document.getElementById('artist-' + i).focus(); }
if (e.key === 'ArrowLeft' && f === 'artist') { e.preventDefault(); document.getElementById('title-' + i).focus(); }
}

function handleInsertKey(e, f) {
if(e.isComposing)return;if (e.key === 'Enter') { e.preventDefault();
if (f === 'rank') document.getElementById('insert-title').focus();
if (f === 'title') document.getElementById('insert-artist').focus();
if (f === 'artist') document.getElementById('insert-album').focus();
if (f === 'album') insertSong();
}
if (e.key === 'ArrowDown') {
if (f === 'rank') document.getElementById('insert-title').focus();
if (f === 'title') document.getElementById('insert-artist').focus();
}}

function insertSong() {
var ri = document.getElementById('insert-rank'); var ti = document.getElementById('insert-title');
var ai = document.getElementById('insert-artist'); var rv = parseInt(ri.value);
var alInp = document.getElementById('insert-album');
if (!rv || !ti.value||!ai.value) return toast('请填写插入位置、歌名和艺人');
var idx = Math.min(Math.max(0, rv - 1), editingList.length);
const added={title:ti.value,artist:ai.value,album:alInp?.value||''}
if(added.album===release(added,+draftDate.slice(0,4)))added.album=db.albums[keyOf(added)]||''
rearrange(()=>editingList.splice(idx,0,added));$('insertMatches').style.display='none';
ri.value = ''; ti.value = ''; ai.value = ''; if (alInp) alInp.value = '';;
ri.focus();
}

function deleteSong(i) { rearrange(()=>editingList.splice(i,1)); }

function renderReentry(currentDate) {
var allDates = Object.keys(db.charts).sort(); var ci = allDates.indexOf(currentDate);
var recentDates=allDates.filter(d=>d<currentDate).slice(-10);
var beforeSet = {};
for (var di = 0; di < recentDates.length; di++) {
var d = recentDates[di]; if (db.charts[d]) {
for (var si = 0; si < db.charts[d].length; si++)
beforeSet[makeSongKey(db.charts[d][si].title, db.charts[d][si].artist)] = true;
}}
var nowSet = Object.fromEntries(editingList.map(s=>[keyOf(s),true]));
if (currentDate && allDates.indexOf(currentDate) >= 0 && db.charts[currentDate]) {
for (var si = 0; si < db.charts[currentDate].length; si++)
nowSet[makeSongKey(db.charts[currentDate][si].title, db.charts[currentDate][si].artist)] = true;
}
var candidates = []; var bk = Object.keys(beforeSet);
for (var ki = 0; ki < bk.length; ki++) {
var k = bk[ki]; if (nowSet[k]) continue;
var h = historyStatsMap[k]; if (!h || h.weeks > 20) continue;
var parts = k.split('|');
candidates.push({title: parts[0], artist: parts[1], weeks: h.weeks, peak: h.peak, key: k});
}
candidates.sort(function(a, b) { return a.weeks - b.weeks; });
var block = document.getElementById('reentry-block'), list = document.getElementById('reentry-list');
if (candidates.length === 0) { block.style.display = 'none'; return; }
block.style.display = 'block';
list.innerHTML = '<div style="font-size:11px;color:#888;margin-bottom:5px;">点击可快速添加到当前榜单末尾</div>';
for (var ci2 = 0; ci2 < candidates.length; ci2++) {
var ca = candidates[ci2]; var div = document.createElement('div'); div.className = 'reentry-item';
div.innerHTML = pic(songCover(ca),ca.title)+'<span>'+escHtml(ca.title)+'<small>'+escHtml(ca.artist)+'</small></span><b>#'+ca.peak+'</b>';
div.onclick = (function(cand) {
return function() { rearrange(()=>editingList.push({title:cand.title,artist:cand.artist,album:db.albums[cand.key]||''})); };
})(ca); list.appendChild(div);
}}

function updateHistorySelect(il) {
var sel = document.getElementById('history-select'); var pv = sel.value;
var keys = Object.keys(db.charts).sort().reverse(); var opts = '';
for (var i = 0; i < keys.length; i++) opts += '<option value="' + escHtml(keys[i]) + '">' + escHtml(keys[i]) + '</option>';
sel.innerHTML = opts;
if (cachedHistoryDate && keys.indexOf(cachedHistoryDate) >= 0) sel.value = cachedHistoryDate;
else if (pv && keys.indexOf(pv) >= 0) sel.value = pv;
renderHistoryView();
}

function onHistorySelectChange() { cachedHistoryDate = document.getElementById('history-select').value; renderHistoryView(); }

function copyTableClean(ds) {
var data = JSON.parse(decodeURIComponent(ds));
var td = document.createElement('div'); td.style.position = 'fixed'; td.style.left = '-9999px';
var ts = 'border:none; background:none; font-family:SimSun,serif; font-size:11pt;';
var h = '<table border="0" cellspacing="0" cellpadding="0"><tbody>';
h += '<tr><td style="' + ts + '">日期</td><td style="' + ts + '">排名</td></tr>';
for (var i = 0; i < data.length; i++)
h += '<tr><td style="' + ts + '">' + data[i].d + '</td><td style="' + ts + '">' + data[i].r + '</td></tr>';
h += '</tbody></table>'; td.innerHTML = h; document.body.appendChild(td);
var range = document.createRange(); range.selectNodeContents(td);
var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
try { document.execCommand('copy'); alert('✅ 已复制！'); } catch (err) { alert('复制失败'); }
document.body.removeChild(td);
}

function calculateYearEnd() {
var fs = document.getElementById('calc-filter-date').value.trim();
var sm = document.getElementById('calc-sort-method').value;
calcPeriod=fs;calcSort=sm;calcDirty=false;var sv=scoreSingles(fs,sm);
var am = {}; for (var i = 0; i < sv.length; i++) {
var so = sv[i]; var an = so.album || 'Single';
if (!am[an]) am[an] = {name: an, points: 0, songs: [], artists: []};
am[an].points += so.points; am[an].songs.push(so);
if (am[an].artists.indexOf(so.artist) < 0) am[an].artists.push(so.artist); }
var al = []; var akeys = Object.keys(am); for (var i = 0; i < akeys.length; i++) al.push(am[akeys[i]]);
al.sort(function(a, b) { return b.points - a.points; });
var arm = {}; for (var i = 0; i < sv.length; i++) {
var so = sv[i]; var ma = so.artist.split(/\s*&\s*/)[0].trim();
if (!arm[ma]) arm[ma] = {name: ma, points: 0, songs: []};
arm[ma].points += so.points; arm[ma].songs.push(so); }
var arl = []; var rkeys = Object.keys(arm); for (var i = 0; i < rkeys.length; i++) arl.push(arm[rkeys[i]]);
arl.sort(function(a, b) { return b.points - a.points; });
calcResults = {songs: sv, albums: al, artists: arl};
document.getElementById('calc-result-area').style.display = 'block'; renderCalcView(); }
function scoreSingles(fs,sm){
var ss = {}; var dates = Object.keys(db.charts);
for (var di = 0; di < dates.length; di++) {
var d = dates[di]; if (fs && !d.startsWith(fs)) continue;
for (var si = 0; si < db.charts[d].length; si++) {
var sg = db.charts[d][si]; if (!sg.title) continue;
var k = makeSongKey(sg.title, sg.artist);
if (!ss[k]) ss[k] = {title: sg.title, artist: sg.artist, points: 0, weeks: 0, peak: 100, weeksAt1: 0, weeksAt2: 0, weeksTop3: 0, weeksTop5: 0, weeksTop10: 0, album: db.albums[k] || ''};
ss[k].points += getPoints(sg.rank); ss[k].weeks += 1;
if (sg.rank < ss[k].peak) ss[k].peak = sg.rank;
if (sg.rank === 1) ss[k].weeksAt1++; if (sg.rank === 2) ss[k].weeksAt2++;
if (sg.rank <= 3) ss[k].weeksTop3++; if (sg.rank <= 5) ss[k].weeksTop5++; if (sg.rank <= 10) ss[k].weeksTop10++;
}}
var sv = []; var skeys = Object.keys(ss); for (var i = 0; i < skeys.length; i++) sv.push(ss[skeys[i]]);
sv.sort(function(a, b) {
if (sm === 'top1' && a.weeksAt1 !== b.weeksAt1) return b.weeksAt1 - a.weeksAt1;
if (sm === 'top2' && a.weeksAt2 !== b.weeksAt2) return b.weeksAt2 - a.weeksAt2;
if (sm === 'top3' && a.weeksTop3 !== b.weeksTop3) return b.weeksTop3 - a.weeksTop3;
if (sm === 'top5' && a.weeksTop5 !== b.weeksTop5) return b.weeksTop5 - a.weeksTop5;
if (sm === 'top10' && a.weeksTop10 !== b.weeksTop10) return b.weeksTop10 - a.weeksTop10;
if (b.points !== a.points) return b.points - a.points; if (a.peak !== b.peak) return a.peak - b.peak; return b.weeks - a.weeks; });
return sv;
}
function renderSongTrend(title, artist) {
var allDates = Object.keys(db.charts).sort(); var history = [];
var minRank = 100, totalWeeks = 0, totalPoints = 0;
for (var di = 0; di < allDates.length; di++) {
var d = allDates[di]; var hit = null;
for (var si = 0; si < db.charts[d].length; si++) {
if (db.charts[d][si].title === title && db.charts[d][si].artist === artist) { hit = db.charts[d][si]; break; }
}
if (hit) { history.push({d: d, r: hit.rank}); if (hit.rank < minRank) minRank = hit.rank; totalWeeks++; totalPoints += getPoints(hit.rank); }
}
if (history.length === 0) return;
var lastDate = history[history.length - 1].d;
var startIdx = allDates.indexOf(history[0].d), endIdx = allDates.indexOf(lastDate);
var allDatesInRange = allDates.slice(startIdx, endIdx + 1);
var segments = [], historyMap = {}, currentSeg = [];
for (var i = 0; i < history.length; i++) historyMap[history[i].d] = history[i].r;
for (var i = 0; i < allDatesInRange.length; i++) {
var d = allDatesInRange[i];
if (historyMap[d] !== undefined) { currentSeg.push({d: d, r: historyMap[d]}); }
else { if (currentSeg.length > 0) { segments.push(currentSeg); currentSeg = []; } }
}
if (currentSeg.length > 0) segments.push(currentSeg);
var trendStr = '', isOut = true, tableRows = ''; var cleanTableData = [];
for (var i = 0; i < allDatesInRange.length; i++) {
var d = allDatesInRange[i]; var hitR = historyMap[d];
var shortD = d.substring(2).replace(/-/g, '/');
if (hitR !== undefined) {
var rTxt = hitR === minRank ? '*' + hitR + '*' : hitR;
if (isOut) { trendStr += rTxt + '(' + shortD + ')-'; isOut = false; }
else trendStr += rTxt + '-';
tableRows += '<tr><td class="date-cell" onclick="jumpToHistoryDate(\'' + d + '\')" title="查看 ' + d + ' 榜单">' + d + '</td><td>' + hitR + '</td></tr>';
cleanTableData.push({d: d, r: hitR});
} else {
if (!isOut) { trendStr += 'out-'; isOut = true; }
tableRows += '<tr><td class="out-cell">' + d + '</td><td class="out-cell">— (出榜)</td></tr>';
}}
var latestDate = allDates[allDates.length - 1];
if (lastDate < latestDate && !isOut) trendStr += 'out';
if (trendStr.endsWith('-')) trendStr = trendStr.slice(0, -1);

 songDetail(title,artist,segments,allDatesInRange,historyMap,cleanTableData,trendStr,minRank,totalWeeks,totalPoints);
}
function renderArtistPage(name) {
var songsMap = {}; var albumMap = {};
var dates = Object.keys(db.charts);
/* First pass: compute global per-album scores (all songs, all artists) using Billboard points */
var globalAlbumScores = {};
for (var di = 0; di < dates.length; di++) {
for (var si = 0; si < db.charts[dates[di]].length; si++) {
var sg = db.charts[dates[di]][si];
var pts = getPoints(sg.rank);
var an = db.albums[makeSongKey(sg.title, sg.artist)] || 'Single';
if (!globalAlbumScores[an]) globalAlbumScores[an] = 0;
globalAlbumScores[an] += pts;
}}
/* Second pass: compute per-singer songs and store album info */
for (var di = 0; di < dates.length; di++) {
for (var si = 0; si < db.charts[dates[di]].length; si++) {
var s = db.charts[dates[di]][si];
if (artistMatches(s.artist, name)) {
if (!songsMap[s.title]) songsMap[s.title] = {peak: 100, weeks: 0, points: 0, fullArtist: s.artist, album: ''};
songsMap[s.title].weeks++;
if (s.rank < songsMap[s.title].peak) songsMap[s.title].peak = s.rank;
songsMap[s.title].points += getPoints(s.rank);
var sk = makeSongKey(s.title, s.artist); var an = db.albums[sk] || 'Single';
songsMap[s.title].album = an;
if (!albumMap[an]) albumMap[an] = {points: 0, songs: []};
albumMap[an].songs.push({title: s.title, artist: s.artist, points: songsMap[s.title].points, peak: songsMap[s.title].peak, weeks: songsMap[s.title].weeks});
}}}
/* Override per-album points with global album scores */
var albumKeys = Object.keys(albumMap);
for (var i = 0; i < albumKeys.length; i++) {
    var aname = albumKeys[i];
    albumMap[aname].points = globalAlbumScores[aname] || albumMap[aname].points;
}
var songKeys = Object.keys(songsMap); var songs = [];
for (var i = 0; i < songKeys.length; i++) {
songs.push({title: songKeys[i], peak: songsMap[songKeys[i]].peak, weeks: songsMap[songKeys[i]].weeks, points: songsMap[songKeys[i]].points, fullArtist: songsMap[songKeys[i]].fullArtist, album: songsMap[songKeys[i]].album});
}
songs.sort(function(a, b) { return b.points - a.points || a.peak - b.peak || b.weeks - a.weeks; });
var albumKeys2 = Object.keys(albumMap); var albums = [];
for (var i = 0; i < albumKeys2.length; i++) {
var a = albumKeys2[i];
albumMap[a].songs.sort(function(x, y) { return y.points - x.points; });
albums.push({name: a, points: albumMap[a].points, songs: albumMap[a].songs});
}
albums.sort(function(a, b) { return b.points - a.points; });
if (songs.length === 0) { document.getElementById('search-results').innerHTML = '<p align=center>未找到数据</p>'; return; }

 artistDetail(name,songs,albums);
}


const $=id=>document.getElementById(id), lib=JSON.parse($('catalog').textContent)
const dates=()=>Object.keys(db.charts).sort(),fmt=n=>Number(n).toLocaleString('en-US')
const clean=t=>String(t||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const keyOf=s=>makeSongKey(s.title,s.artist)
const has=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k)
function escHtml(t){return String(t??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))}
const ico={
 edit:'M16 3l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15zM3 4h7M3 9h4M14 20h7',
 music:'M9 18V5l12-2v13M9 9l12-2M9 18a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0M21 16a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0',
 disc:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 11a6 6 0 0 1 5-5m7 7a6 6 0 0 1-5 5',
 bars:'M4 20v-7h3v7zM11 20V4h3v16zM18 20V9h3v11z',
 pulse:'M2 13h4l3-9 5 16 3-10 2 3h3',box:'M3 4h18v5H3zM5 10v10h14V10M10 13h4',
 settings:'M10 2h4l1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-2-1-3 1-1 3h-4l-1-3-3-1-2 1-2-4 2-2v-2L2 9l2-4 2 1 3-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 reset:'M3 10a9 9 0 1 1 1 7M3 4v6h6M12 8v5l3 2',
 external:'M6 18L18 6M7 6h11v11',check:'M4 12l5 5L20 6',plus:'M12 4v16M4 12h16',
 add:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 8v8m-4-4h8',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 find:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
 copy:'M8 8h12v13H8zM4 16V3h11',drag:'M9 5h.1M9 12h.1M9 19h.1M15 5h.1M15 12h.1M15 19h.1',x:'M6 6l12 12M6 18L18 6',user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0'
}
function icon(n){return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${n==='drag'?3:1.8}"><path d="${ico[n]}"/></svg>`}
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').hidden=true,3000)}
let current='history',draftDate='',dirty=false,weekCache=null,returnTo=null,calcDirty=true,backTrail=[],mutation=0
const releaseNames=Object.keys(lib.art)
function imgURL(n){return has(lib.art,n)?lib.art[n]:''}
const originalNames=new Set(lib.known)
const normalMap=new Map(releaseNames.map(n=>[clean(n),n]))
const baseName=s=>s.replace(/\s*(?:\(|\[)(?:deluxe|expanded|bonus|special edition|the encore).*?[)\]]\s*$/i,'').trim()
const merged={'The Life of a Showgirl: The Encore':'The Life of a Showgirl','Fancy Some More?':'Fancy That','Man’s Best Friend (Bonus Track Version)':"Man's Best Friend"}
const owners={'REVIVE+':'IVE','SYNK : PARALLEL LINE':'aespa','Quantum Baby':'Tinashe','KISS OF LIFE':'KISS OF LIFE','FIRESTARTER':'K/DA & League of Legends Music','Wicked':'Various Artists','Barbie The Album':'Various Artists','2022 Winter SMTOWN : SMCU PALACE':'SMTOWN'}
function release(s,y=9999){
 const k=keyOf(s),n=(db.albums[k]||'').trim()
 if(n===lib.original[k]&&has(lib.versions,k)){
  if(k==='CHANEL|Tyla'&&y<2026)return n
  return lib.versions[k].album
 }
 return n
}

const originalMovie='If This Was a Movie|Taylor Swift'
const isDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&!isNaN(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d
function firstFridayAfter(day){
 if(!isDay(day))return ''
 const dt=new Date(day+'T00:00:00Z')
 dt.setUTCDate(dt.getUTCDate()+((5-dt.getUTCDay()+7)%7||7))
 return dt.toISOString().slice(0,10)
}
function cleanArtwork(link){
 try{const u=new URL(link);return u.protocol==='https:'&&/^(?:[a-z0-9-]+\.)*mzstatic\.com$/i.test(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:''}catch{return ''}
}
function cleanReleaseSource(link){
 try{const u=new URL(link);return u.protocol==='https:'&&u.hostname==='music.apple.com'&&!u.username&&!u.password&&!u.port?u.href:''}catch{return ''}
}
function readReleases(data){
 const result=Object.create(null)
 if(!data||typeof data!=='object')return result
 for(const [n,v] of Object.entries(data)){
  if(!n.trim()||!v||!['专辑','EP','单曲','单曲专辑'].includes(v.type))continue
  result[n]=Object.freeze({type:v.type,date:isDay(v.date)?v.date:'',art:cleanArtwork(v.art),source:cleanReleaseSource(v.source),artist:String(v.artist||'').slice(0,250)})
 }
 return result
}
function recordOf(n){
 if(!n)return null
 if(db.releases&&has(db.releases,n))return db.releases[n]
 return has(lib.dates,n)?lib.dates[n]:null
}
function standardName(n){
 if(!n)return ''
 if(has(merged,n))return merged[n]
 const plain=baseName(n)
 return plain!==n&&recordOf(plain)?plain:n
}
function albumDetails(n){
 const base=standardName(n),own=recordOf(n),main=recordOf(base)
 if(!base||/^(?:single|单曲|单曲专辑|TM4)$| - single$/i.test(n))return null
 if(!own?.date||['单曲','单曲专辑'].includes(own.type))return null
 if(!main||!['专辑','EP'].includes(main.type)||!main.date)return null
 const start=own?.date&&own.date>main.date?own.date:main.date
 return {name:base,date:main.date,start}
}
function eligible(s,when){
 const week=typeof when==='string'&&when.length===10?when:''
 const year=week?+when.slice(0,4):+when||9999
 const spec=albumDetails(release(s,year))
 return spec&&(!week||week>spec.start)?spec.name:''
}
function releaseLine(name,xs){
 const r=recordOf(name),single=r&&['单曲','单曲专辑'].includes(r.type)
 if(!r?.date)return ''
 const day=firstFridayAfter(r.date),first=xs[0]?.d
 const link=r.source?`<a href="${escHtml(r.source)}" target="_blank" rel="noopener noreferrer" title="发行资料来源">${escHtml(r.date)} ↗</a>`:escHtml(r.date)
 return `<div class="releaseLine"><span>发行日 ${link}</span>${single?'':`<span>周榜最早计分 ${day}</span>${first?`<span>首次上榜 ${escHtml(first)} · #${xs[0].rank}</span>`:''}`}</div>`
}


const draftReleases=Object.create(null)
function editorAlbum(s){
 const stored=db.albums[keyOf(s)]||''
 return s.album&&s.album!==stored?s.album:release(s,+$('editor-date').value.slice(0,4))
}
function songCover(s,y=9999){
 const k=keyOf(s)

 let name=s.album&&s.album!==db.albums[k]?s.album:release(s,y)
 const custom=(current==='editor'&&s.album?draftReleases[name]:null)||recordOf(name)
 if(custom?.art)return {url:custom.art}
 if(!has(lib.art,name)&&standardName(name)!==name)name=standardName(name)
 if(has(lib.songArt,name))name=lib.songArt[name]
 if(has(lib.art,name))return name
 return normalMap.get(clean(name))||normalMap.get(clean(baseName(name)))||''
}
function pic(n,alt='',klass=''){
 const url=typeof n==='object'&&n?n.url:imgURL(n)
 return url?`<img class="pic ${klass}" draggable="false" decoding="async" loading="lazy" src="${url}" alt="${escHtml(alt)}">`:`<span class="pic emptyPic ${klass}">${icon('music')}</span>`
}
function go(type,data,content,cls='textLink'){return `<button type="button" class="${cls}" data-go="${type}" data-key="${escHtml(JSON.stringify(data))}">${content}</button>`}
function media(s,y,mini=false){return go('song',[s.title,s.artist],pic(songCover(s,y),s.title)+`<span>${escHtml(s.title)}</span>`,'media'+(mini?' mini':''))}
function albumArt(n){
 if(recordOf(n)?.art)return {url:recordOf(n).art}
 if(has(lib.art,n))return n
 const first=weeks().series.get(n)?.[0]?.tracks?.[0]||allSongs().find(s=>db.albums[keyOf(s)]===n)
 return first?songCover(first):''
}
function albumLink(n,withCover=false){return n?go('album',n,(withCover?pic(albumArt(n),n):'')+'<span>'+escHtml(n)+'</span>',withCover?'media':'textLink muted'):'—'}
function artistLinks(a){return a.split(/\s*&\s*/).map(n=>go('artist',n.trim(),escHtml(n))).join('<span class="mute"> &amp; </span>')}
function rank(r){return `<span class="number n${r<=3?r:0}">${r}</span>`}
function badge(status){
 const t=String(status||'—'),[kind,str]=t.includes('New')?['new','NEW']:t.includes('Re')?['re','RE']:t.includes('⬆')||t.startsWith('+')?['up','↑ '+t.replace(/\D/g,'')]:t.includes('⬇')||/^-\d/.test(t)?['down','↓ '+t.replace(/\D/g,'')]:['same','—']
 return `<span class="badge ${kind}">${str}</span>`
}
function weeks(){
 if(weekCache)return weekCache
 const series=new Map(),table=new Map(),ds=dates()
 let previous=new Map()
 for(let index=0;index<ds.length;index++){
  const d=ds[index],y=+d.slice(0,4),byAlbum=new Map(),seen=new Set()
  for(const s of db.charts[d].slice().sort((a,b)=>a.rank-b.rank)){
   const key=keyOf(s)
   if(!s.title||seen.has(key))continue
   seen.add(key)
   const name=eligible(s,d)
   if(!name)continue
   if(!byAlbum.has(name))byAlbum.set(name,{name,d,points:0,tracks:[],artist:owners[name]||(!has(lib.dates,name)&&recordOf(name)?.artist)||s.artist.split(' & ')[0].trim()})
   const a=byAlbum.get(name)
   a.points+=getPoints(s.rank);a.tracks.push(s)
  }
  const ordered=[...byAlbum.values()].sort((a,b)=>b.points-a.points||a.tracks[0].rank-b.tracks[0].rank)
  ordered.forEach((x,j)=>{
   if(!series.has(x.name))series.set(x.name,[])
   const past=series.get(x.name),last=previous.get(x.name)
   x.rank=j+1;x.weeks=past.length+1;x.peak=Math.min(x.rank,past.at(-1)?.peak??Infinity)
   x.change=last?last.rank===x.rank?'—':last.rank>x.rank?'+'+(last.rank-x.rank):String(last.rank-x.rank):past.length?'Re-entry':'New'
   x.artist=past[0]?.artist||x.artist;past.push(x)
  })
  table.set(d,ordered);previous=byAlbum
 }
 return weekCache={series,table,ds}
}
function currentAlbums(d){return weeks().table.get(d)||[]}
const views={editor:['个人试排','CHART PREVIEW'],history:['单曲周榜','WEEKLY SINGLES'],albums:['专辑周榜','WEEKLY ALBUMS'],search:['走势查询','CHART HISTORY'],calculator:['年榜计算器','CHART CALCULATOR'],settings:['偏好与资料','PREFERENCES']}
function updateBanner(){
 const d=$('history-select').value,last=dates().at(-1),s=db.charts[last]||[]
 const [name,tag]=views[current],onAlbum=current==='albums'
 let items=current==='editor'?editingList.filter(x=>x.title):onAlbum?currentAlbums(d):current==='history'?(db.charts[d]||[]):current==='calculator'&&calcResults.songs.length?calcResults.songs:s
 const year=Number((current==='editor'?draftDate:current==='history'?d:last||'').slice(0,4))
 let covers=items.slice(0,3).map(t=>onAlbum?albumArt(t.name):songCover(t,current==='calculator'?+calcPeriod.slice(0,4)||9999:year))
 if(current==='search'&&detail){
  const name=detail.type==='album'?canonical(detail.key):detail.type==='song'?release({title:detail.key[0],artist:detail.key[1]}):''
  const similar=detail.type==='artist'?allSongs().filter(s=>artistMatches(s.artist,detail.key)):weeks().series.get(name)?.flatMap(z=>z.tracks)||[]
  const lead=detail.type==='song'?songCover({title:detail.key[0],artist:detail.key[1]}):name?albumArt(name):''
  covers=[...new Set([lead,...similar.map(s=>songCover(s)),...covers].filter(Boolean))].slice(0,3)
 }
 const deckKey=covers.map(x=>typeof x==='object'?x.url:x).join('|')
 if($('deck').dataset.key!==deckKey){
  $('deck').dataset.key=deckKey
  $('deck').innerHTML='<div class="recordDisc"></div>'+covers.map((c,i)=>pic(c,'','cover'+i)).join('')+'<span class="star">✦</span><span class="star sm">✦</span>'
 }
 $('heading').textContent=name;$('kicker').textContent=tag;document.title=name+' · DeiBoard'
 const counts=items.length
 let text=current==='editor'?(draftDate||'').replaceAll('-','.')+'　/　'+(db.charts[draftDate]?'已存周榜':getLastDate(draftDate)?'沿用 '+getLastDate(draftDate).replaceAll('-','.')+' 排名':'新一期')+(dirty?'　·　仅供预览':''):current==='history'||onAlbum?(d||'暂无榜单').replaceAll('-','.')+'　/　'+counts+(onAlbum?' 张专辑':' 首单曲'):current==='calculator'?(innerWidth<=700?'Billboard　/　按周计分':'第 1 名 36,000 分　/　第 10 名 15,600 分　/　第 50 名 1,200 分'):current==='search'?'单曲、专辑与艺人的历次上榜表现':'页面动效、发行归属与公开数据下载'
 $('blurb').textContent=text
}
function updateInfo(){
 const ds=dates()
 $('dbInfo').innerHTML=`<div><i></i>公开榜单 · 只读</div><strong>${ds.length} 期周榜</strong><small>最近一期　${escHtml(ds.at(-1)||'—')}</small>`
}
function switchTab(t,follow=false){
 const oldTab=current
 if(current==='search'&&(!follow||t!=='search')){stopTrace();chartWatcher?.disconnect()}
 if(!follow){returnTo=null;backTrail=[];detail=null}
 current=t
 document.querySelectorAll('.section').forEach(s=>s.classList.toggle('active',s.id===(t==='albums'?'history':t)))
 document.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav===t))
 document.querySelectorAll('[data-nav]').forEach(el=>{if(el.dataset.nav===t)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')})
 $('shareBoard').hidden=t==='editor'||t==='settings'
 if(t==='editor'&&!draftDate)loadEditorData()
 if(t==='history'||t==='albums'){
  if(!follow)$('histFilter').value=''
  updateHistorySelect(false)
 }
 if(t==='settings')showNotices()
 if(t==='calculator'&&calcDirty)calculateYearEnd()
 if(t==='search'){
  if(!follow){$('search-input').value='';discover()}
  $('return').hidden=!returnTo&&!backTrail.length
 }
 $('search-suggestions').style.display='none'
 updateBanner();window.scrollTo({top:0,behavior:'instant'})
 if((oldTab==='albums'&&t==='history')||(oldTab==='history'&&t==='albums'))glide($('history-view'),t==='albums'?12:-12,0)
 if(oldTab==='search'&&t==='search'&&!follow)glide($('search-results'))
}
function moveWeek(dir){
 let sel=$('history-select'),idx=sel.selectedIndex-dir
 if(idx>=0&&idx<sel.options.length){sel.selectedIndex=idx;onHistorySelectChange()}
}
function weekJump(d,album){
 cachedHistoryDate=d;$('histFilter').value='';switchTab(album?'albums':'history')
}
function renderHistoryView(){
 const sel=$('history-select'),d=sel.value,is=current==='albums',prior=$('history-view').dataset.day
 cachedHistoryDate=d
 $('histS').classList.toggle('active',!is);$('histA').classList.toggle('active',is)
 $('weekMethod').hidden=!is;
 $('backWeek').disabled=!d||sel.selectedIndex===sel.options.length-1;$('nextWeek').disabled=sel.selectedIndex<=0
 $('history-view').classList.toggle('albumTable',is);const q=clean($('histFilter').value),y=+d.slice(0,4)
 const rows=(is?currentAlbums(d):(db.charts[d]||[])).filter(x=>!q||clean([x.name,x.title,x.artist,is?x.tracks.map(z=>z.title+' '+z.artist).join(' '):release(x,y)].join(' ')).includes(q))
 const cells=rows.map(x=>`<tr><td>${rank(x.rank)}</td><td>${is?albumLink(x.name,true):media(x,y)}</td><td>${artistLinks(x.artist)}</td><td>${is?fmt(x.points):albumLink(release(x,y))}</td>${is?'<td>'+x.tracks.length+'</td>':''}<td>${x.weeks}</td><td>${x.peak}</td><td>${badge(is?x.change:x.status)}</td></tr>`).join('')
 $('history-view').dataset.day=d
 $('history-view').innerHTML=table(is?['排名','专辑','艺人','本周积分','曲目','周数','最高','变化']:['排名','单曲','艺人','所属发行','周数','最高','变化'],cells)
 if(prior&&prior!==d)glide($('history-view'),prior<d?13:-13,0)
 updateBanner()
}
function table(cols,body){return `<div class="tableFrame"><table><thead><tr>${cols.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${body||emptyRow(cols.length)}</tbody></table></div>`}
function emptyRow(n){return '<tr><td class="noData" colspan="'+n+'">没有匹配的记录</td></tr>'}
function allSongs(){
 const u=new Map()
 for(const d of dates().reverse())for(const s of db.charts[d])if(s.title&&!u.has(keyOf(s)))u.set(keyOf(s),s)
 return [...u.values()]
}
function coverButton(i,s){return `<span class="coverBtn">${pic(songCover(s,+$('editor-date').value.slice(0,4)),s.title)}</span>`}
function touchEditor(i){
 dirty=true
 const s=editingList[i],btn=$('editor-list').children[i]?.querySelector('.coverBtn')
 if(btn)btn.innerHTML=pic(songCover(s,+draftDate.slice(0,4)),s.title)
 updateBanner()
}
function startWeek(){
 if(dirty&&!confirm('重新载入会清除这次个人试排，继续吗？')){$('editor-date').value=draftDate;return}
 $('save-summary').style.display='none';loadEditorData()
}
function insertFind(){
 const box=$('insertMatches'),q=clean($('insert-title').value)
 if(!q){box.style.display='none';return}
 const hits=allSongs().filter(s=>clean(s.title).includes(q)).slice(0,6)
 box.innerHTML=hits.map((s,i)=>`<button type="button" data-insert="${i}">${pic(songCover(s),s.title)}<span>${escHtml(s.title)}<small>${escHtml(s.artist)}</small></span></button>`).join('')
 box.style.display=hits.length?'block':'none'
 box.onclick=e=>{let btn=e.target.closest('[data-insert]');if(!btn)return
 const s=hits[+btn.dataset.insert];$('insert-title').value=s.title;$('insert-artist').value=s.artist;$('insert-album').value=editorAlbum(s);box.style.display='none';}
}
function wave(){
 $('banner').querySelector('.waves').innerHTML='<svg viewBox="0 0 1100 160" preserveAspectRatio="none">'+Array.from({length:34},(_,i)=>`<path d="M205 ${215-i*2} C 474 ${207-i*5},610 ${-115+i*8},875 ${58+i*3} S 1100 ${156-i*6},1200 -40" fill="none" stroke="#d4e0ff" stroke-width=".7" stroke-opacity=".32"/>`).join('')+'</svg>'
}


function rearrange(apply){
 const list=$('editor-list'),rows=[...list.children],reduce=noMotion()
 const positions=reduce?null:new Map(editingList.map((s,i)=>[s,rows[i]?.getBoundingClientRect().top]))
 apply();dirty=true;renderEditor();renderReentry(draftDate)
 if(reduce)return
 const moves=[...list.children].map((el,i)=>({el,top:el.getBoundingClientRect().top,was:positions.get(editingList[i])}))
 for(const {el,top,was} of moves){
  if(top>innerHeight+100||top< -100||was===top)continue
  const dy=was===undefined?-10:Math.max(-100,Math.min(100,was-top))
  el.animate([{transform:'translateY('+dy+'px)',opacity:was===undefined?.3:.95},{transform:'none',opacity:1}],{duration:215,easing:'cubic-bezier(.2,.68,.25,1)'})
 }
}



let detail=null,chartWatcher,trendRows=[],trendAlbum=false,trendTitle=''
const subhead=(title,right='')=>`<div class="subhead"><h3>${title}</h3>${right}</div>`
const note=t=>`<div class="rules">${escHtml(t)}</div>`
function portrait(n,title,type,links,metrics,actions=''){
 return `<article class="portrait">${pic(n,title)}<div class="identity"><div class="eyebrow">${type}</div><h2>${escHtml(title)}</h2><div>${links}</div>${actions}</div><div class="metrics">${metrics.map(([a,v])=>`<div><small>${a}</small><b>${v}</b></div>`).join('')}</div></article>`
}
function trendMetrics(rows,album=false){
 const hits=rows.filter(x=>x.r)
 return [['最高名次','#'+Math.min(...hits.map(x=>x.r))],['在榜周数',hits.length],['冠军周数',hits.filter(x=>x.r===1).length],[album?'周榜累计积分':'累计积分',fmt(hits.reduce((a,x)=>a+x.points,0))]]
}


const systemMotion=matchMedia('(prefers-reduced-motion: reduce)')
const noMotion=()=>document.documentElement.dataset.motion==='off'
function setupMotion(){
 const settings=$('settings')
 settings.querySelector('.controls').insertAdjacentHTML('afterend',`<div class="controls motionPrefs"><label for="effects">页面动效</label><select id="effects"><option value="light">轻量动效</option><option value="system">跟随系统</option><option value="off">关闭动效</option></select><small>控制走势绘制、列表展开与页面切换，仅在当前浏览器生效。</small></div>`)
 const field=$('effects'),pref='deiboard_public_motion'
 try{field.value=localStorage.getItem(pref)||'light'}catch{}
 if(!field.value)field.value='light'
 function update(){
  const off=field.value==='off'||field.value==='system'&&systemMotion.matches
  document.documentElement.dataset.motion=off?'off':'light'
  if(off)stopTrace()
 }
 update()
 systemMotion.addEventListener('change',update)
 field.onchange=()=>{
  update()
  try{localStorage.setItem(pref,field.value);toast('已更新页面动效')}catch{toast('当前浏览器无法保存偏好，设置仅在本页生效')}
 }
}


function glide(el,dx=0,dy=5,duration=235){
 if(!el||noMotion())return
 el._glide?.cancel()
 el._glide=el.animate([{opacity:.48,transform:`translate(${dx}px,${dy}px)`},{opacity:1,transform:'none'}],{duration,easing:'cubic-bezier(.2,.72,.22,1)'})
}
// Per-week monotone Hermite slopes. Each gap starts a new curve.
function smoothTrace(rows,x,y,base){
 const vals=rows.map(z=>z.r?y(z.r):null),pieces=[]
 const slopes=vals.map((v,i)=>{
  const prev=vals[i-1],next=vals[i+1]
  if(v==null||prev==null||next==null)return 0
  const a=v-prev,b=next-v
  return a*b>0?2*a*b/(a+b):0
 })
 let line='',area='',start=0
 for(let i=0;i<vals.length;i++){
  const v=vals[i]
  if(v==null)continue
  let cmd
  if(vals[i-1]==null){
   start=i;cmd=`M${x(i)} ${v}`
  }else{
   const px=x(i-1),third=(x(i)-px)/3,py=vals[i-1],a=py+slopes[i-1]/3,b=v-slopes[i]/3
   cmd=`C${px+third} ${a} ${x(i)-third} ${b} ${x(i)} ${v}`
   pieces[i-1]=[py,a,b,v]
  }
  line+=cmd;area+=cmd
  if(vals[i+1]==null)area+=`L${x(i)} ${base}H${x(start)}Z`
 }
 const at=u=>{
  const j=Math.floor(u),q=u-j,s=1-q,c=pieces[j]
  if(!c)return q===0?vals[j]:null
  return s*s*s*c[0]+3*s*s*q*c[1]+3*s*q*q*c[2]+q*q*q*c[3]
 }
 return {line,area,at}
}
let stopTrace=()=>{}
function revealTrace(el,rows,curve,x,animate){
 stopTrace()
 const g=el.querySelector('.traceInk'),clip=el.querySelector('#revealBox'),head=el.querySelector('.traceHead')
 if(!animate||noMotion()||!g)return
 let raf=0,observer,started=null,ended=false
 const finish=()=>{
  ended=true;cancelAnimationFrame(raf);observer?.disconnect()
  g.removeAttribute('clip-path');head.setAttribute('opacity','0')

 }
 stopTrace=finish

 const count=rows.length,duration=count===1?410:Math.min(1280,770+count*6)
 g.setAttribute('clip-path','url(#traceClip)')
 const run=now=>{
  if(ended||!el.isConnected||!el.contains(g)||current!=='search')return finish()
  if(started==null)started=now
  const t=Math.min(1,(now-started)/duration)
  if(t>=1)return finish()
  const u=(count-1)*(t+.52*t*(1-t)),i=Math.floor(u)
  const pos=count===1?x(0):x(i)+(u-i)*(x(i+1)-x(i)),v=curve.at(u)
  clip.setAttribute('width',pos+(count===1?8:3))
  if(v==null)head.setAttribute('opacity','0')
  else{
   head.setAttribute('opacity',Math.min(1,t*9,(1-t)*8))
   head.setAttribute('transform',`translate(${pos} ${v}) scale(${count===1?.6+1.15*t:1})`)
  }
  raf=requestAnimationFrame(run)
 }
 const play=()=>{if(ended||raf)return;observer?.disconnect();raf=requestAnimationFrame(run)}
 if('IntersectionObserver' in window){
  observer=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting&&e.intersectionRatio>=.18))play()},{threshold:.18})
  observer.observe(el)
 }else play()
}
function drawChart(rows,animate=true){
 const el=$('plot');if(!el||!rows.length)return
 const w=Math.max(180,el.clientWidth),h=224,p=36,end=w-16,t=15,b=h-30
 const peak=Math.min(...rows.filter(z=>z.r).map(z=>z.r)),max=Math.max(5,Math.ceil(Math.max(...rows.map(z=>z.r||0))/5)*5)
 const x=i=>rows.length===1?(p+end)/2:p+(end-p)*i/(rows.length-1),y=r=>t+(r-1)*(b-t)/(max-1)
 el.dataset.traceWidth=String(w)
 const curve=smoothTrace(rows,x,y,b),spacing=(end-p)/Math.max(1,rows.length-1)
 let dots='',grid=''
 const steps=max<=5?4:max<=10?5:max<=20?max/5:5
 for(let i=0;i<=steps;i++){
  let r=Math.max(1,Math.round(max*i/steps)),v=y(r)
  grid+=`<path d="M${p} ${v}H${end}" stroke="#e4e8f1" stroke-dasharray="4 4"/><text x="0" y="${v+4}">#${r}</text>`
 }
 const n=Math.min(rows.length,Math.max(2,Math.floor(w/118)))
 for(let j=0;j<n;j++){
  const i=n===1?0:Math.round((rows.length-1)*j/(n-1))
  grid+=`<text x="${x(i)}" text-anchor="${n===1?'middle':j===0?'start':j===n-1?'end':'middle'}" y="${h-3}">${escHtml(rows[i].d)}</text>`
 }
 for(let i=0;i<rows.length;i++){
  const r=rows[i].r
  if(!r)continue
  const edge=!rows[i-1]?.r||!rows[i+1]?.r,gold=r===peak
  const radius=spacing<10?Math.max(2,Math.min(spacing*.39,gold?4.4:3)):(gold?4.6:3.25)
  if(spacing>=9||gold||edge)dots+=`<circle cx="${x(i)}" cy="${y(r)}" r="${radius}" fill="${gold?'#f3a824':'#4e54df'}" stroke="white" stroke-width="${spacing<8?.85:1.6}"/>`
 }
 el.innerHTML=`<svg width="100%" height="${h}" role="img" aria-label="每周排名，最高第 ${peak} 名"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#5158ed" stop-opacity=".22"/><stop offset="1" stop-color="#5158ed" stop-opacity=".01"/></linearGradient><linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="${p}" x2="${end}"><stop stop-color="#4457df"/><stop offset="1" stop-color="#7050dc"/></linearGradient><clipPath id="traceClip"><rect id="revealBox" width="0" height="${h}"/></clipPath></defs>${grid}<g class="traceInk"><path d="${curve.area}" fill="url(#fade)"/><path class="trendLine" d="${curve.line}" stroke="url(#ink) #4e54df" stroke-linecap="round" stroke-width="2.8" stroke-linejoin="round" fill="none"/>${dots}</g><g class="traceHead" opacity="0"><circle r="10" fill="#6156eb" fill-opacity=".16"/><circle r="4.3" fill="#5652df" stroke="#fff" stroke-width="1.7"/></g></svg><i id="cross"></i><i id="focusPoint"></i><output id="tooltip"></output>`
 revealTrace(el,rows,curve,x,animate)
 el.classList.remove('tracking');const cross=$('cross'),tip=$('tooltip'),focus=$('focusPoint')
 let idx=0,visible=false
 function show(i){
  i=Math.max(0,Math.min(rows.length-1,i))
  if(visible&&idx===i)return
  if(!visible)stopTrace()
  idx=i;visible=true
  const z=rows[i],pos=x(i)
  tip.textContent=z.d+(z.r?'　#'+z.r+'　'+fmt(z.points)+' 分':'　未上榜')
  el.classList.add('tracking')
  cross.style.left=pos+'px';focus.hidden=!z.r
  if(z.r){focus.style.left=pos+'px';focus.style.top=y(z.r)+'px';focus.classList.toggle('gold',z.r===peak)}
  tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,pos-tip.offsetWidth/2))+'px'
  tip.style.top=(z.r&&y(z.r)<65?78:6)+'px'
 }
 const hover=e=>show(Math.round((e.clientX-el.getBoundingClientRect().left-p)/(end-p)*(rows.length-1)))
 el.onpointermove=hover;el.onpointerdown=hover
 el.onpointerleave=el.onblur=()=>{visible=false;el.classList.remove('tracking')}
 el.onclick=e=>{if(e.detail)hover(e);weekJump(rows[idx].d,trendAlbum)}
 el.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(idx+(e.key==='ArrowLeft'?-1:1))}if(e.key==='Enter')el.click()}
}


function showPeriod(yr='',clicked=false){
 stopTrace();chartWatcher?.disconnect()
 const rows=trendRows.filter(z=>z.d.startsWith(yr))
 document.querySelectorAll('[data-period]').forEach(b=>b.classList.toggle('active',b.dataset.period===yr))
 const hits=rows.filter(z=>z.r)
 $('trendInfo').textContent=hits.length?'最高 #'+Math.min(...hits.map(z=>z.r))+'　·　上榜 '+hits.length+' 周':'本年度没有上榜记录'
 $('weeklyRows').innerHTML=table(['周榜日期','排名','积分',trendAlbum?'本周计分单曲':'名次变化'],rows.map(z=>`<tr><td>${go('date',[z.d,trendAlbum],escHtml(z.d),'dateLink')}</td><td>${z.r?rank(z.r):'出榜'}</td><td>${z.r?fmt(z.points):'—'}</td><td>${!z.r?'—':trendAlbum?'<div class="contrib">'+z.tracks.map(s=>media(s,+z.d.slice(0,4),true)+'<b>#'+s.rank+'</b>').join('')+'</div>':badge(z.change)}</td></tr>`).join(''))
 if(!hits.length){$('plot').innerHTML='';$('plot').hidden=true}else{
  $('plot').hidden=false;drawChart(rows)
  let w=+$('plot').dataset.traceWidth
  chartWatcher=new ResizeObserver(()=>{if($('plot')&&$('plot').clientWidth&&$('plot').clientWidth!==w){w=$('plot').clientWidth;drawChart(rows,false)}})
  chartWatcher.observe($('plot'))
  if(clicked)glide($('weeklyRows'),0,4,205)
 }
}
function trendPanel(rows,a){
 trendRows=rows;trendAlbum=a
 const years=[...new Set(rows.filter(z=>z.r).map(z=>z.d.slice(0,4)))]
 return `<section class="trend"><div class="subhead"><h3>${icon('pulse')} ${a?'专辑':'单曲'}周榜走势<button class="playTrace" type="button" aria-label="重播走势动画" title="重播走势动画">${icon('reset')}</button></h3><div class="presets">${years.length>1?['',...years].map(y=>`<button data-period="${y}">${y||'全部'}</button>`).join(''):''}</div></div><div class="caption"><span id="trendInfo"></span><span>金色圆点标记最高位，点击查看当周榜单</span></div><div id="plot" tabindex="0" aria-label="使用左右方向键查看周次，按 Enter 打开周榜"></div></section>`
}
const historyTable=()=>subhead('逐周记录','<button class="btn btn-gray" id="copyTrend">'+icon('copy')+'复制到 Excel</button>')+'<div id="weeklyRows"></div>'
function enablePlot(){
 showPeriod()
 $('copyTrend').onclick=()=>{const yr=document.querySelector('[data-period].active')?.dataset.period||'';copyTableClean(encodeURIComponent(JSON.stringify(trendRows.filter(x=>x.r&&x.d.startsWith(yr)).map(({d,r})=>({d,r})))))}
}
function songDetail(title,artist,segments,ds,hist,cleanData,trendStr,minRank,totalWeeks,totalPoints){
 const s={title,artist},name=release(s),rows=ds.map((d,i)=>{
  const r=hist[d],last=hist[ds[i-1]]
  return {d,r,points:r?getPoints(r):0,change:!i?'New':!last?'Re-entry':last>r?'+'+(last-r):String(last-r)}
 })
 const actions=''
 const ref=lib.notes[title]||(title==='Henry, come on'?'这里使用《Henry, come on》的单曲封面。':'')||(/this is what you came for/i.test(title)&&artist.includes('Taylor')?'暂无此版本的独立发行图，借用 Calvin Harris 与 Rihanna 的单曲封面。':'')
 $('search-results').innerHTML=portrait(songCover(s),title,'SINGLE',artistLinks(artist)+(name?'　/　'+albumLink(name):''),trendMetrics(rows),actions)+(ref?note(ref):'')+trendPanel(rows,false)+`<details class="rules"><summary>文字走势　·　${segments.length} 段</summary><p>${escHtml(trendStr)}</p></details>`+historyTable()
 enablePlot()
}
function canonical(n){
 if(weeks().series.has(n))return n
 if(recordOf(n))return standardName(n)
 if(has(merged,n))return merged[n]
 if(weeks().series.has(baseName(n)))return baseName(n)
 const candidate=allSongs().find(s=>db.albums[keyOf(s)]===n&&release(s)!==n)
 return candidate&&eligible(candidate,9999)||n
}
function renderAlbumPage(raw){
 const name=canonical(raw),xs=weeks().series.get(name)||[],songs=new Map(),byDate=new Map(xs.map(z=>[z.d,z]))
 for(const z of xs)for(const s of z.tracks){
  const k=keyOf(s)
  if(!songs.has(k))songs.set(k,{title:s.title,artist:s.artist,points:0,weeks:0,peak:Infinity})
  const v=songs.get(k);v.points+=getPoints(s.rank);v.weeks++;v.peak=Math.min(v.peak,s.rank)
 }
 if(!xs.length)for(const d of dates())for(const s of db.charts[d])if(release(s,+d.slice(0,4))===name||(db.albums[keyOf(s)]||'Single')===name){
  if(!songs.has(keyOf(s)))songs.set(keyOf(s),{title:s.title,artist:s.artist,points:0,weeks:0,peak:Infinity})
  const v=songs.get(keyOf(s));v.points+=getPoints(s.rank);v.weeks++;v.peak=Math.min(v.peak,s.rank)
 }
 const titles=[...songs.values()].sort((a,b)=>b.points-a.points)
 const rows=xs.length?dates().filter(d=>d>=xs[0].d&&d<=xs.at(-1).d).map(d=>({...byDate.get(d),d,r:byDate.get(d)?.rank})):[]
 const artist=xs[0]?.artist||titles[0]?.artist||''
 const record=recordOf(name)
 const type=xs.length?((record?.type||lib.types[name])==='EP'?'EP':'ALBUM'):escHtml(record?.type||lib.types[name]||'发行档案')
 const summary=portrait(albumArt(name)||(titles[0]?songCover(titles[0]):''),name,type,artistLinks(artist)+'　/　'+titles.length+' 首上榜单曲',xs.length?trendMetrics(rows,true):[],releaseLine(name,xs))
 $('search-results').innerHTML=summary+albumYearDetails(name)+(xs.length?trendPanel(rows,true):note(record?.date&&['专辑','EP'].includes(record.type)?'发行后尚无专辑周榜记录。以下是关联单曲的单曲榜成绩。':'暂无专辑榜名次。独立单曲和单曲专辑不参榜，专辑或 EP 须先补齐发行日期。'))+
 subhead(xs.length?'专辑周榜计分曲目':'关联单曲')+table(xs.length?['单曲','艺人','累计贡献','计分周数','最高位']:['单曲','艺人','单曲积分','周数','最高位'],titles.map(s=>`<tr><td>${media(s)}</td><td>${artistLinks(s.artist)}</td><td>${fmt(s.points)}</td><td>${s.weeks}</td><td>#${s.peak}</td></tr>`).join(''))+(xs.length?historyTable():'')

 if(xs.length)enablePlot()
}

const compactArtist=matchMedia('(max-width: 760px)')
function artistBlock(kind,entries){
 const isSong=kind==='songs',title=isSong?'上榜单曲':'上榜专辑',total=entries.length,listId='artist-'+kind
 const content=entries.map((z,i)=>{
  const link=isSong?media(z):albumLink(z.name,true)
  const credit=isSong?(z.artist===detail?.key&&release(z)?albumLink(release(z)):artistLinks(z.artist)+(release(z)?'<span class="creditSplit"> / </span>'+albumLink(release(z)):'')):'最高 #'+z.peak+'　·　'+z.weeks+' 周'
  const trail=isSong?'最高 #'+z.peak+'　·　'+z.weeks+' 周':'周榜累计积分'
  return `<li class="artistRow"><b class="artistRank">${i+1}</b><div class="artistWork">${link}<div class="artistCredit">${credit}</div></div><div class="artistScore"><b>${fmt(z.points)}</b><small>${trail}</small></div></li>`
 }).join('')
 return `<section class="artistBlock" data-kind="${kind}"><div class="artistTop"><h3 id="${listId}-title">${icon(isSong?'music':'disc')}${title}<span>${total}</span></h3><button class="listToggle" aria-expanded="false" aria-controls="${listId}" hidden><span>展开全部</span>${icon('right')}</button></div>${total?`<ol id="${listId}" class="artistList" aria-labelledby="${listId}-title">${content}</ol>`:'<p class="artistEmpty">暂无上榜记录</p>'}</section>`
}
function rememberArtist(){
 if(detail?.type!=='artist')return null
 const state={raw:$('rawAlbums')?.open}
 document.querySelectorAll('.artistBlock').forEach(el=>{
  state[el.dataset.kind]={open:el.classList.contains('isOpen'),top:el.querySelector('ol')?.scrollTop||0}
 })
 return state
}
function bindArtistBlocks(state){
 for(const el of document.querySelectorAll('.artistBlock')){
  const btn=el.querySelector('.listToggle'),list=el.querySelector('ol')
  if(!list)continue
  const saved=state?.[el.dataset.kind]
  let movement=null
  function setOpen(open,animate=false){
   const limit=compactArtist.matches?3:5,total=list.children.length
   btn.hidden=total<=limit
   open=!!open&&!btn.hidden
   const old=list.clientHeight
   movement?.cancel()
   if(!open)list.scrollTop=0
   el.classList.toggle('isOpen',open)
   btn.setAttribute('aria-expanded',String(open))
   btn.querySelector('span').textContent=open?'收起':'展开全部'
   btn.setAttribute('aria-label',(open?'收起':'展开全部')+(el.dataset.kind==='songs'?'上榜单曲':'上榜专辑'))
   list.tabIndex=open?0:-1
   for(let i=limit;i<total;i++)list.children[i].inert=!open
   for(let i=0;i<Math.min(total,limit);i++)list.children[i].inert=false
   if(!animate||noMotion())return
   const target=list.clientHeight,height=Math.abs(old-target)
   if(height<1)return
   movement=list.animate([{height:old+'px',maxHeight:'none',overflow:'hidden'},{height:target+'px',maxHeight:'none',overflow:'hidden'}],{duration:open?325:245,easing:'cubic-bezier(.22,.72,.22,1)'})
  }
  setOpen(saved?.open)
  if(saved?.top)list.scrollTop=saved.top
  btn.onclick=()=>setOpen(!el.classList.contains('isOpen'),true)
  el.refreshSize=()=>setOpen(el.classList.contains('isOpen'))
 }
 if($('rawAlbums'))$('rawAlbums').open=!!state?.raw
}
compactArtist.addEventListener('change',()=>document.querySelectorAll('.artistBlock').forEach(el=>el.refreshSize?.()))
function artistDetail(name,songs,albums){
 const rows=songs.map(s=>({...s,artist:s.fullArtist})),names=new Set(rows.map(s=>eligible(s,9999)).filter(Boolean))
 const items=[...names].map(n=>weeks().series.get(n)).filter(Boolean).map(a=>({name:a[0].name,points:a.reduce((v,z)=>v+z.points,0),weeks:a.length,peak:a.at(-1).peak})).sort((a,b)=>b.points-a.points)
 $('search-results').innerHTML=portrait(rows.length?songCover(rows[0]):'',name,'ARTIST','上榜作品 · 按累计积分排序',[['上榜单曲',rows.length],['冠军单曲',rows.filter(s=>s.peak===1).length],['上榜专辑',items.length],['单曲积分',fmt(rows.reduce((a,x)=>a+x.points,0))]])+
 `<div class="artistGrid">${artistBlock('songs',rows)}${artistBlock('albums',items)}</div>`+
 `<details class="rules" id="rawAlbums"><summary>按原始专辑归属查看</summary>${table(['发行名称','曲目数','总积分'],albums.map(a=>`<tr><td>${albumLink(a.name,true)}</td><td>${new Set(a.songs.map(keyOf)).size}</td><td>${fmt(a.points)}</td></tr>`).join(''))}</details>`
 bindArtistBlocks(detail?.artistState)
 for(const btn of document.querySelectorAll('.artistWork .media'))btn.title=btn.textContent.trim()
 for(const c of document.querySelectorAll('.artistCredit'))c.title=c.textContent.trim()

}


function discover(){
 detail=null
 const d=dates().at(-1)
 if(!d){$('search-results').innerHTML=note('保存或导入一期榜单后，就可以查询走势。');return}
 $('search-results').innerHTML=`<div class="split">${[['本周单曲',db.charts[d]],['本周专辑',currentAlbums(d)]].map(([h,a],i)=>'<section>'+subhead(h,go('date',[d,!!i],'查看本周榜单 →'))+table(['排名',i?'专辑':'单曲','艺人'],a.slice(0,10).map(x=>`<tr><td>${rank(x.rank)}</td><td>${i?albumLink(x.name,true):media(x)}</td><td>${artistLinks(x.artist)}</td></tr>`).join(''))+'</section>').join('')}</div>`
}
function visit(type,key,back=false,artistState=null){
 if(type==='date'){weekJump(...key);return}
 if(!back){
  if(current!=='search')returnTo={t:current,y:window.scrollY}
  else backTrail.push({detail,y:window.scrollY,artistState:rememberArtist(),period:document.querySelector('[data-period].active')?.dataset.period})
 }
 stopTrace();chartWatcher?.disconnect();detail={type,key,artistState}
 switchTab('search',true)
 $('search-input').value=type==='song'?key[0]:key
 $('search-results').innerHTML=''
 if(type==='song')renderSongTrend(...key)
 else if(type==='album')renderAlbumPage(key)
 else renderArtistPage(key)
 if(!$('search-results').innerHTML)$('search-results').innerHTML=note('没有找到上榜记录。')
 glide($('search-results'),back?-7:0,back?0:7)
}
function backToList(){
 let y=0
 if(backTrail.length){
  const p=backTrail.pop();y=p.y
  if(p.detail){visit(p.detail.type,p.detail.key,true,p.artistState);if(p.period&&$('plot'))showPeriod(p.period)}
  else{$('search-input').value='';discover();$('return').hidden=!returnTo}
 }else if(returnTo){
  y=returnTo.y;const t=returnTo.t;returnTo=null;switchTab(t,true)
 }else switchTab('search')
 window.scrollTo({top:y,behavior:'instant'})
}
function lookup(q){
 const text=clean(q),songs=allSongs(),artists=new Map(),albums=new Map()
 if(!text)return []
 const matches=[]
 for(const s of songs){
  const n=eligible(s,9999)||release(s)
  if(n&&(clean(n).includes(text)||clean(release(s)).includes(text)))albums.set(n,s)
  for(const a of s.artist.split(/\s*&\s*/))if(clean(a).includes(text))artists.set(a,s)
  if(clean(s.title+' '+s.artist).includes(text))matches.push(['song',[s.title,s.artist],s.title,s.artist,songCover(s)])
 }
 const list=[...albums].map(([n,s])=>['album',n,n,weeks().series.has(n)?'专辑':'发行',albumArt(n)||songCover(s)])
 const people=[...artists].map(([a,s])=>['artist',a,a,'艺人',songCover(s)])
 const score=t=>clean(t[2])===text?0:clean(t[2]).startsWith(text)?1:2
 return [...matches,...list,...people].sort((a,b)=>score(a)-score(b))
}
function suggest(){
 const menu=$('search-suggestions'),q=$('search-input').value
 if(!clean(q)){menu.style.display='none';return}
 const hits=lookup(q)
 menu.innerHTML=hits.slice(0,40).map(([type,key,title,sub,n])=>go(type,key,pic(n,title)+'<span>'+escHtml(title)+'<small>'+escHtml(sub)+'</small></span>','hit')).join('')||'<p>没有找到匹配的作品或艺人</p>'
 menu.style.display='block'
}
function performSearch(q,a,artist){
 if(q)return visit(artist?'artist':'song',artist?q:[q,a],true)
 const hit=lookup($('search-input').value)[0]
 if(hit)visit(hit[0],hit[1]);else toast('请输入榜单中的歌名、专辑名或艺人名')
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-go]')
 if(el)visit(el.dataset.go,JSON.parse(el.dataset.key))
 const yr=e.target.closest('[data-period]')
 if(yr)showPeriod(yr.dataset.period,true)
 if(e.target.closest('.playTrace')){
  const yr=document.querySelector('[data-period].active')?.dataset.period||''
  drawChart(trendRows.filter(z=>z.d.startsWith(yr)))
 }
 if(!e.target.closest('.search-wrapper'))$('search-suggestions').style.display='none'
 if(!e.target.closest('#insert-title'))$('insertMatches').style.display='none'
})
$('search-input').oninput=suggest
$('search-input').onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter')performSearch();if(e.key==='Escape')$('search-suggestions').style.display='none';if(e.key==='ArrowDown'){$('search-suggestions').querySelector('button')?.focus();e.preventDefault()}}
$('search-suggestions').onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();(e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling||$('search-input'))?.focus()}if(e.key==='Escape'){$('search-input').focus();$('search-suggestions').style.display='none'}}



let calcPeriod='',calcSort='points',copyRows=[]

// Both the live calculator and the frozen archive use full single scores.
// Weekly album ranks are display metadata only, including in a points tie.
function sumAlbumTracks(singles){
 const groups=new Map()
 for(const song of singles){
  if(!song.disc)continue
  if(!groups.has(song.disc))groups.set(song.disc,{name:song.disc,points:0,tracks:[]})
  const group=groups.get(song.disc)
  group.points+=song.points
  group.tracks.push(song)
 }
 const rows=[...groups.values()]
 for(const group of rows)group.tracks.sort((a,b)=>b.points-a.points)
 return rows.sort((a,b)=>b.points-a.points||b.tracks[0].points-a.tracks[0].points||(a.name<b.name?-1:a.name>b.name?1:0))
}


// Apply the archive's existing release-year requirement, never a weekly cutoff.
const albumScoreCache=new Map()
let albumScoreRevision=-1
function annualAlbumScores(period){
 const fs=String(period||'')
 if(albumScoreRevision!==mutation){albumScoreCache.clear();albumScoreRevision=mutation}
 if(albumScoreCache.has(fs))return albumScoreCache.get(fs)
 const singles=[]
 if(fs.length>=4){
  const year=+fs.slice(0,4)
  for(const song of scoreSingles(fs,'points')){
   const album=albumDetails(release(song,year))
   if(album&&+album.start.slice(0,4)<=year)singles.push({...song,disc:album.name})
  }
 }else{
  // For all-time or partial-year prefixes count each qualifying year once.
  const all=new Map()
  const years=new Set(dates().filter(d=>d.startsWith(fs)).map(d=>d.slice(0,4)))
  for(const year of years)for(const row of annualAlbumScores(year))for(const s of row.tracks){
   const k=JSON.stringify([row.name,keyOf(s)]),old=all.get(k)
   if(old)old.points+=s.points
   else all.set(k,{...s})
  }
  singles.push(...all.values())
 }
 const rows=sumAlbumTracks(singles)
 albumScoreCache.set(fs,rows)
 return rows
}
function aggregateAlbums(fs,sort='points'){
 const ranked=annualAlbumScores(fs)
 const history=weeks().series
 const groups=ranked.map(({name,tracks,points},index)=>{
  const xs=(history.get(name)||[]).filter(x=>x.d.startsWith(fs))
  const peak=xs.length?Math.min(...xs.map(x=>x.rank)):null
  const by=k=>xs.filter(x=>x.rank<=k).length
  const artist=owners[name]||xs[0]?.artist||recordOf(name)?.artist||tracks[0].artist.split(' & ')[0].trim()
  return {name,artist,points,peak,songs:tracks.length,weeks:xs.length,top1:by(1),top2:by(2)-by(1),top3:by(3),top5:by(5),top10:by(10),annualRank:index+1}
 })
 // Optional user-selected weekly statistics change the view, never the annual score.
 return sort==='points'?groups:groups.sort((a,b)=>b[sort]-a[sort]||a.annualRank-b.annualRank)
}
function albumYearDetails(name){
 const years=[...new Set(dates().map(d=>d.slice(0,4)))].reverse(),panels=[]
 for(const year of years){
  const a=annualAlbumScores(year).find(x=>x.name===name)
  if(!a)continue
  const tracks=a.tracks.map(s=>`<li>${media({...s,album:''},+year,true)}<b>${fmt(s.points)}</b></li>`).join('')
  panels.push(`<details class="albumYear"><summary><span>${year} 年榜积分</span><small>${a.tracks.length} 首单曲</small><strong>${fmt(a.points)}</strong>${icon('right')}</summary><div>收录单曲的全年积分合计，包含当年发行前的成绩。</div><ul>${tracks}</ul></details>`)
 }
 return panels.length?'<section class="albumYears" aria-label="专辑年榜积分">'+panels.join('')+'</section>':''
}


function renderCalcView(){
 const mode=calcViewMode,q=clean($('calcFilter').value),a=mode==='weekly',s=mode==='songs',art=mode==='artists'
 const y=parseInt(calcPeriod.slice(0,4))||9999,rows=a?aggregateAlbums(calcPeriod,calcSort):calcResults[mode]
 const heads=s||a?['排名',s?'单曲':'专辑','艺人',s?'所属发行':'计分曲目',a?'单曲总分':'积分','最高','周数','冠军','亚军','前 3','前 5','前 10']:['排名',art?'艺人':'原始归属',art?'代表单曲 · 前 5':'收录单曲 · 前 10','积分','单曲数']
 const cols=['points','peak','weeks','top1','top2','top3','top5','top10']
 const sel=s||a?cols.indexOf(calcSort)+4:3
 const heading=heads.map((h,i)=>`<th class="${i===sel?'selected':''}">${h}${i===sel?' ↓':''}</th>`).join('')
 copyRows=[heads]
 const list=[],maximum=Math.max(1,...rows.map(z=>z.points))
 rows.forEach((x,j)=>{
  const n=s?release(x,y):x.name
  if(q&&!clean([x.title,n,x.artist,x.artists?.join(' '),Array.isArray(x.songs)?x.songs.map(v=>v.title).join(' '):''].join(' ')).includes(q))return
  let cells,values
  if(s||a){
   const stat=s?[x.points,x.peak,x.weeks,x.weeksAt1,x.weeksAt2,x.weeksTop3,x.weeksTop5,x.weeksTop10]:cols.map(f=>x[f]??'—')
   values=[j+1,s?x.title:x.name,x.artist,s?n:x.songs,...stat]
   cells=[rank(j+1),s?media({...x,album:''},y):albumLink(n,true),artistLinks(x.artist),s?albumLink(n):x.songs,...stat.map((v,i)=>i?v:fmt(v))]
  }else{
   const song=x.songs[0],short=x.songs.slice(0,art?5:10),label=short.map(s=>s.title).join(' / ')
   values=[j+1,n,label,x.points,x.songs.length]
   cells=[rank(j+1),art?go('artist',n,escHtml(n)):go('album',n,pic(has(lib.art,n)?n:songCover(song,y),n)+'<span>'+escHtml(n)+'</span>','media'),'<div class="contrib">'+short.map(z=>media(z,y,true)).join('')+'</div>',fmt(x.points),x.songs.length]
  }
  const scoreIndex=a||s?4:3
  cells[scoreIndex]+='<div class="scoreline"><div style="width:'+x.points/maximum*100+'%"></div></div>'
  copyRows.push(values)
  list.push('<tr>'+cells.map((c,i)=>`<td data-label="${heads[i]}" class="${i===sel?'selected':''}">${c}</td>`).join('')+'</tr>')
 })
 $('calc-result-table').dataset.kind=mode; $('calc-result-table').classList.toggle('grouped',!(s||a));$('calc-table-head').innerHTML='<tr>'+heading+'</tr>'
 const target=$('calc-table-body'),key=[calcPeriod,calcSort,mode].join('|')
 target.innerHTML=list.join('')||emptyRow(heads.length)
 if(target.dataset.view&&target.dataset.view!==key)glide($('calc-result-table'),0,5,210)
 target.dataset.view=key
 $('calcContext').textContent=(calcPeriod||'全部日期')+'　/　'+dates().filter(d=>d.startsWith(calcPeriod)).length+' 期　·　'+(q?list.length+' / ':'')+rows.length+(s?' 首单曲':a?' 张专辑。积分为全部收录单曲的合计，含当年先行曲。最高位、周数等为专辑周榜统计。':art?' 位首位署名艺人，按总分排序':' 个原始发行标签，按总分排序，含单曲')
 document.querySelectorAll('[data-calc]').forEach(b=>b.classList.toggle('active',b.dataset.calc===mode))
 const years=[...new Set(dates().map(d=>d.slice(0,4)))].reverse()
 $('presets').innerHTML=['',...years].map(yr=>`<button class="${yr===calcPeriod?'active':''}" data-yr="${yr}">${yr||'全部'}</button>`).join('')
 updateBanner()
}
async function copyCalcTable(){
 const t=copyRows.map(r=>r.map(x=>String(x??'').replace(/[\r\n\t]/g,' ')).join('\t')).join('\r\n')
 try{await navigator.clipboard.writeText(t);toast('已复制 '+(copyRows.length-1)+' 条榜单记录')}
 catch(e){
  let el=document.createElement('textarea');el.value=t;document.body.appendChild(el);el.select()
  toast(document.execCommand('copy')?'已复制榜单记录':'复制失败，请手动选中表格复制');el.remove()
 }
}
function init(){


 setupMotion()
 $('reentry-block').open=innerWidth>940
 document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i))
 document.querySelectorAll('[data-nav]').forEach(el=>el.onclick=()=>switchTab(el.dataset.nav))
 document.querySelectorAll('[data-calc]').forEach(el=>el.onclick=()=>{calcViewMode=el.dataset.calc;$('calcFilter').value='';renderCalcView()})
 $('presets').onclick=e=>{let b=e.target.closest('[data-yr]');if(b){$('calc-filter-date').value=b.dataset.yr;calculateYearEnd()}}
 $('calc-sort-method').onchange=calculateYearEnd
 $('calc-filter-date').value=dates().at(-1)?.slice(0,4)||''
 $('editor-date').value=getNextFriday()
 $('editor-date').onchange=startWeek
 wave();updateInfo()
}


function showNotices(){
 const songs=allSongs(),q=clean($('releaseFilter').value)
 const list=songs.filter(s=>!q||clean([s.title,s.artist,release(s),db.albums[keyOf(s)]].join(' ')).includes(q))
 $('releaseCount').textContent=list.length+' 首单曲'
 $('releaseList').innerHTML=table(['单曲','艺人','所属发行'],list.map(s=>`<tr><td>${media(s)}</td><td>${artistLinks(s.artist)}</td><td>${albumLink(release(s))}</td></tr>`).join(''))
}
function downloadList(){
 const file=new Blob([JSON.stringify({charts:db.charts,albums:db.albums,releases:db.releases,settings:{size:db.settings.size}})],{type:'application/json'})
 const a=document.createElement('a');a.download='DeiBoard-'+dates().at(-1)+'.json';a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function copyPreview(){
 const list=editingList.filter(s=>s.title)
 if(!list.length)return toast('请先添加单曲')
 const t=['排名\t单曲\t艺人\t所属发行',...list.map((s,i)=>[i+1,s.title,s.artist,editorAlbum(s)].map(v=>String(v).replace(/[\r\n\t]+/g,' ')).join('\t'))].join('\r\n')
 try{await navigator.clipboard.writeText(t);toast('已复制个人试排结果')}catch{toast('浏览器未允许复制')}
}
function publicLocation(){
 const url=new URL('./',location.href)
 if(current==='search'&&detail){
  const v=detail.type==='song'?detail.key:[detail.key]
  url.hash=[detail.type,...v.map(encodeURIComponent)].join('/')
 }else if(current==='albums'||current==='history')url.hash=current+'/'+$('history-select').value
 else if(current!=='editor'&&current!=='settings')url.hash=current
 return url.href
}
async function shareBoard(){
 const url=publicLocation()
 try{
  if(navigator.share&&innerWidth<=820){await navigator.share({title:document.title,url});return}
  await navigator.clipboard.writeText(url);toast('已复制当前页面的链接')
 }catch(e){if(e.name!=='AbortError')prompt('复制链接',url)}
}
function showEntry(){
 try{
  const [t,...v]=location.hash.slice(1).split('/').map(decodeURIComponent)
  if(['history','albums'].includes(t)&&has(db.charts,v[0])){weekJump(v[0],t==='albums');return}
  if(t==='calculator'||t==='search'||t==='albums'){switchTab(t);return}
  if(['album','song','artist'].includes(t)&&v[0]){
   const songs=allSongs()
   if(t==='song'&&songs.some(s=>s.title===v[0]&&s.artist===v[1]))return visit(t,v.slice(0,2))
   if(t==='artist'&&songs.some(s=>artistMatches(s.artist,v[0])))return visit(t,v[0])
   if(t==='album'&&(weeks().series.has(v[0])||songs.some(s=>[release(s),db.albums[keyOf(s)]].includes(v[0]))))return visit(t,v[0])
  }
 }catch{}
 switchTab('history')
}
function safeRead(d){
 if(!d||!d.charts||!d.albums||!Object.keys(d.charts).length)throw Error('Missing chart data')
 const cleanCharts=Object.create(null),releases=Object.create(null)
 for(const [date,chart] of Object.entries(d.charts)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(chart))throw Error('Unexpected chart format')
  cleanCharts[date]=Object.freeze(chart.map(s=>{
   if(typeof s.title!=='string'||typeof s.artist!=='string'||!Number.isInteger(+s.rank)||+s.rank<1)throw Error('Unexpected single')
   return Object.freeze({title:s.title,artist:s.artist,rank:+s.rank,weeks:+s.weeks||1,peak:+s.peak||+s.rank,status:String(s.status??'')})
  }))
 }
 for(const [k,n] of Object.entries(d.albums))if(typeof n==='string')releases[k]=n
 return Object.freeze({charts:Object.freeze(cleanCharts),releases:Object.freeze(readReleases(d.releases)),albums:Object.freeze(releases),settings:Object.freeze({size:parseInt(d.settings?.size)||50})})
}

// Public data only. Loading by immutable commit also catches edits to the same issue.
async function startPublic(){
 const repo='Deiboard/Deiboard-My-Own-Music-Chart-Maker-',file='deiboard_data.json'
 const api='https://api.github.com/repos/'+repo+'/',raw='https://raw.githubusercontent.com/'+repo+'/'
 let active=null,busy=false,lastCheck=0
 const status=document.createElement('div')
 status.className='dataStatus'
 status.innerHTML='<span id="dataSource" role="status"></span><button type="button" id="checkData">'+icon('reset')+'检查更新</button>'
 $('history-view').before(status)
 const label=$('dataSource'),button=$('checkData')
 const readable=time=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(time))
 async function read(url,timeout,headers){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout)
  try{
   const r=await fetch(url,{cache:'no-store',signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',headers})
   if(!r.ok)throw Error('Unavailable')
   return await r.json()
  }finally{clearTimeout(timer)}
 }
 async function recent(){
  const tag=Date.now()
  let ref='main',time=''
  try{
   const [commit]=await read(api+'commits?sha=main&path='+file+'&per_page=1&_='+tag,2400)
   if(/^[a-f0-9]{40}$/.test(commit?.sha)&&Number.isFinite(Date.parse(commit.commit?.committer?.date))){
    ref=commit.sha;time=commit.commit.committer.date
    if(active?.ref===ref)return active
    if(active?.time&&Date.parse(time)<Date.parse(active.time))return active
   }
  }catch{}
  let charts
  const data=async(url,options)=>safeRead(await read(url,6500,options))
  const sources=[()=>data(raw+ref+'/'+file+(time?'':'?v='+tag)),()=>data(api+'contents/'+file+'?ref='+ref+'&_='+tag,{Accept:'application/vnd.github.raw+json'})]
  // Start an independent route only if the first one stalls or fails.
  let delay
  const primary=sources[0]()
  const alternate=new Promise((resolve,reject)=>{
   let started=false
   const run=()=>{if(started)return;started=true;sources[1]().then(resolve,reject)}
   delay=setTimeout(run,1600);primary.catch(run)
  })
  try{charts=await Promise.any([primary,alternate])}finally{clearTimeout(delay)}
  return {charts,ref,time}
 }
 async function published(){
  const charts=safeRead(await read('./'+file+'?v='+Date.now(),8000))
  return {charts,ref:'pages',time:''}
 }
 function describe(){
  status.classList.toggle('backup',active.ref==='pages')
  label.textContent=active.ref==='pages'?'网站备份 · 暂未连上仓库':active.time?'更新于 '+readable(active.time):'已从公开仓库载入'
  label.title=active.time?'北京时间 · 数据版本 '+active.ref.slice(0,7):''
 }
 function inCharts(){return current==='history'||current==='albums'}
 function replace(next){
  const last=dates().at(-1),shown=$('history-select').value
  const newest=Object.keys(next.charts.charts).sort().at(-1)
  if(newest<last)throw Error('Stale snapshot')
  active=next
  weekCache=null;mutation++;calcDirty=true
  if(!dirty)draftDate=''
  const locked=/^#(?:history|albums)\//.test(location.hash)
  cachedHistoryDate=shown===last&&!locked||!has(db.charts,shown)?newest:shown
  if($('calc-filter-date').value===last.slice(0,4))$('calc-filter-date').value=newest.slice(0,4)
  if(!$('editor-list').children.length||!dirty)$('editor-date').value=getNextFriday()
  updateInfo();updateHistorySelect(false);updateBanner()
 }
 async function refresh(manual=false){
  if(busy||!inCharts()||(!manual&&(document.hidden||Date.now()-lastCheck<45000)))return
  busy=true;button.disabled=true;status.classList.add('checking')
  try{
   const next=await recent()
   if(!inCharts())return
   const changed=next!==active&&JSON.stringify(next.charts)!==JSON.stringify(active.charts)
   if(changed)replace(next)
   else if(next.time||!active.time)active=next
   describe()
   if(changed)toast('周榜已更新 · '+dates().at(-1))
   else if(manual)toast('已核对最新榜单 · '+dates().at(-1))
  }catch{
   label.textContent='暂时无法核对 · 保留当前榜单'
   status.classList.add('backup')
   if(manual)toast('无法连接公开仓库，请稍后再试')
  }finally{
   busy=false;lastCheck=Date.now();button.disabled=false;status.classList.remove('checking')
  }
 }
 try{
  const live=recent()
  let late=false,delay
  // A blocked external connection must never prevent the Pages copy from opening.
  const backup=new Promise((resolve,reject)=>{
   let started=false
   const run=()=>{if(started)return;started=true;published().then(resolve,reject)}
   delay=setTimeout(run,3200);live.catch(run)
  })
  try{active=await Promise.any([live,backup])}finally{clearTimeout(delay)}
  late=active.ref==='pages'
  Object.defineProperty(window,'db',{get:()=>active.charts,configurable:false})
  init()
  document.body.classList.remove('booting')
  $('waitScreen').remove()
  showEntry();describe();lastCheck=Date.now()
  if(late)live.then(next=>{
   if(active.ref==='pages'&&!busy&&inCharts()){replace(next);describe()}
  }).catch(()=>{})
  button.onclick=()=>refresh(true)
  window.addEventListener('hashchange',showEntry)
  window.addEventListener('pageshow',ev=>{if(ev.persisted)refresh()})
  window.addEventListener('online',()=>refresh())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
  document.addEventListener('click',ev=>{if(ev.target.closest('[data-nav="history"],[data-nav="albums"]'))refresh()})
  setInterval(()=>{if(!document.hidden&&inCharts()&&Date.now()-lastCheck>170000)refresh()},30000)
 }catch(e){
  console.error('DeiBoard',e.message)
  if($('waitScreen'))$('waitScreen').innerHTML='<strong>暂时无法载入榜单</strong><p>请检查网络连接后重试。</p><button class="btn btn-blue" onclick="location.reload()">重新载入</button>'
 }
}
startPublic()
