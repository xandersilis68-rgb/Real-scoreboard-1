
// Enhanced app.js - Implements full feature set: modes, sets, breaks, timeouts rules, reset, Firestore live rooms (optional), PWA-friendly.
// Assumes index.html provides relevant IDs (modeChips, timedChips, startBtn, board, leftHalf, rightHalf, etc.)
// Firebase: uses window.FB_CFG if present and Firestore v8 SDK loaded before this script.

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const load = (k, d=null) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch(e){ return d; } };


// Utility: decide readable text color (black/white) for a given hex background
function contrastColor(hex) {
  try{
    if(!hex) return '#000';
    hex = hex.replace('#','');
    if(hex.length===3){ hex = hex.split('').map(c=>c+c).join(''); }
    const r = parseInt(hex.substr(0,2),16);
    const g = parseInt(hex.substr(2,2),16);
    const b = parseInt(hex.substr(4,2),16);
    const lum = 0.299*r + 0.587*g + 0.114*b;
    return lum > 150 ? '#111' : '#fff';
  }catch(e){ return '#000'; }
}

// --- State model ---
let state = {
  mode: 'indoor', // indoor (best of 5) or beach (best of 3)
  timed: false,
  matchSeconds: 20*60,
  setIndex: 0,
  sets: [], // array of {A: pts, B: pts}
  A: { name:'Team A', points:0, sets:0, timeouts:2, color:'#1E88E5' },
  B: { name:'Team B', points:0, sets:0, timeouts:2, color:'#E53935' },
  serve: 'A',
  inBreak: false,
  breakSeconds: 120,
  viewOnly: false,
  liveRoom: null, // firestore room id
  lastUpdate: Date.now()
};

// Firestore
let fb = null;
let db = null;
if(window.firebase && window.FB_CFG){
  try{
    firebase.initializeApp(window.FB_CFG);
    fb = firebase;
    db = firebase.firestore();
    console.log('Firebase initialized');
  }catch(e){ console.warn('Firebase init failed', e); }
}

// Elements
const elems = {};
['modeChips','timedChips','startBtn','board','leftHalf','rightHalf','scoreA','scoreB','nameA','nameB','teamAName','teamBName',
 'toA','toB','toDotsA','toDotsB','serveA','serveB','matchTime','timer','liveOpen','viewBanner','fsModal','fsTitle','fsBody','fsClose','resetBtn','coinBtn','coinResult','confetti']
.forEach(id=> elems[id]=document.getElementById(id));

// Helpers
function save(){ state.lastUpdate = Date.now(); store('vb_state', state); if(state.liveRoom) pushLive(); }
function loadState(){ const s = load('vb_state', null); if(s){ state = Object.assign(state, s); } 
  // ensure color defaults
  state.A.color = state.A.color || '#1E88E5'; state.B.color = state.B.color || '#E53935'; }

function fmtTime(s){ const m = Math.floor(s/60); const ss = s%60; return `${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`; }
function toSecs(mmss){ const parts = (mmss||'0:00').split(':').map(p=>parseInt(p||'0',10)); return (parts[0]||0)*60 + (parts[1]||0); }
function majority(){ return state.mode==='indoor' ? 3 : 2; }
function setTargetFor(index){ const final = (index === (majority()*2-1)); return final ? 15 : (state.mode==='indoor'?25:21); } // beach normal 21 commonly

// UI updates
function refreshUI(){
  elems.nameA.textContent = state.A.name; elems.nameB.textContent = state.B.name;
  elems.scoreA.textContent = state.A.points; elems.scoreB.textContent = state.B.points;
  elems.toDotsA.textContent = '■ '.repeat(state.A.timeouts).trim();
  elems.toDotsB.textContent = '■ '.repeat(state.B.timeouts).trim();
  elems.timer && (elems.timer.textContent = fmtTime(state.matchSeconds));
  document.querySelectorAll('#modeChips .chip').forEach(btn=> btn.classList.toggle('active', btn.dataset.mode===state.mode));
  document.querySelectorAll('#timedChips .chip').forEach(btn=> btn.classList.toggle('active', btn.dataset.timed===String(state.timed)));
  // serve icons
  if(state.serve==='A'){ elems.serveA && elems.serveA.classList.remove('hidden'); elems.serveB && elems.serveB.classList.add('hidden'); }
  else { elems.serveB && elems.serveB.classList.remove('hidden'); elems.serveA && elems.serveA.classList.add('hidden'); }
  // view-only UI
  if(state.viewOnly){ document.body.classList.add('viewer'); elems.viewBanner && elems.viewBanner.classList.remove('hidden'); }
  else { document.body.classList.remove('viewer'); elems.viewBanner && elems.viewBanner.classList.add('hidden'); }
}
function showFs(title, html, type='info'){ // type: info|error|success
  const fs = elems.fsModal; if(!fs) { alert(title + '\n\n' + (html||'')); return; }
  elems.fsTitle.textContent = title; elems.fsBody.innerHTML = html || '';
  fs.classList.remove('hidden'); fs.dataset.type = type;
}
function closeFs(){ const fs = elems.fsModal; if(fs) fs.classList.add('hidden'); }
if(elems.fsClose) elems.fsClose.addEventListener('click', closeFs);

// Timer logic
let matchTimer = null;
function startMatchTimer(){
  stopMatchTimer();
  if(!state.timed) return;
  matchTimer = setInterval(()=>{
    state.matchSeconds = Math.max(0, state.matchSeconds-1);
    refreshUI();
    // disable timeouts in last 5 minutes
    if(state.timed && state.matchSeconds <= 5*60){ elems.toA && (elems.toA.disabled=true); elems.toB && (elems.toB.disabled=true); }
    if(state.matchSeconds<=0){ stopMatchTimer(); showFs('Match time ended', '<div class="note">Timed match ended.</div>','info'); save(); }
  },1000);
}
function stopMatchTimer(){ if(matchTimer){ clearInterval(matchTimer); matchTimer=null; } }

// Scoring & sets
function checkSetWin(){
  const target = setTargetFor(state.setIndex);
  const a = state.A.points, b = state.B.points;
  if((a>=target || b>=target) && Math.abs(a-b)>=2){
    // set finished
    state.sets.push({A:a,B:b});
    state.A.sets = state.sets.filter(s=>s.A> s.B).length +0; // not perfect but we'll compute match later
    state.B.sets = state.sets.filter(s=>s.B> s.A).length +0;
    const winner = a>b? 'A':'B';
    // celebration & set animation
    showFs('Set finished', `<div>${a} – ${b} (${state.A.name} vs ${state.B.name})</div>`, 'success');
    celebrate('set');
    // between sets break
    state.inBreak = true;
    startBreakCountdown().then(()=>{
      // reset points, increment setIndex, reset timeouts
      state.setIndex +=1;
      state.A.points = 0; state.B.points = 0;
      state.A.timeouts = 2; state.B.timeouts = 2;
      state.inBreak = false;
      refreshUI();
      save();
      // check match over
      const aWins = state.sets.filter(s=>s.A> s.B).length;
      const bWins = state.sets.filter(s=>s.B> s.A).length;
      if(aWins >= majority() || bWins >= majority()){
        // match over
        const winnerName = aWins > bWins ? state.A.name : state.B.name;
        showMatchSummary(winnerName);
      }
    });
    save();
  }
}

function incScore(team, n=1){
  if(state.viewOnly || state.inBreak) return;
  if(team==='A') state.A.points += n; else state.B.points += n;
  save();
  // switch serve to scoring team (optional)
  state.serve = team;
  checkSetWin();
  refreshUI();
  save();
}

// Break countdown (2 minutes)
function startBreakCountdown(){
  return new Promise((resolve)=>{
    let t = state.breakSeconds;
    showFs('Between sets', `<div style="text-align:center;font-size:2rem">Break: <span id="breakCount">${fmtTime(t)}</span></div>`, 'info');
    const iv = setInterval(()=>{
      t--; const el = document.getElementById('breakCount'); if(el) el.textContent = fmtTime(t);
      if(t<=0){ clearInterval(iv); closeFs(); resolve(); }
    },1000);
  });
}

// Timeouts
function takeTimeout(team){
  if(state.viewOnly || state.inBreak) return;
  // disabled in last 5 minutes of timed matches
  if(state.timed && state.matchSeconds <= 5*60){ showFs('Timeout disabled', '<div>Timeouts are disabled in the last 5 minutes of timed matches.</div>','error'); return; }
  const side = team==='A'? state.A: state.B;
  if(side.timeouts<=0){ showFs('No timeouts left', '<div>This team has no timeouts remaining this set.</div>','error'); return; }
  side.timeouts -=1;
  save(); refreshUI();
  // show fullscreen timeout view (30s)
  showTimeoutFullscreen(side.name);
}
function showTimeoutFullscreen(teamName){
  showFs('Timeout', `<div style="font-size:2rem;text-align:center">${teamName} timeout<br><span id="toCount">30</span></div>`,'info');
  let t=30; const iv = setInterval(()=>{ t--; const el=document.getElementById('toCount'); if(el) el.textContent = t; if(t<=0){ clearInterval(iv); closeFs(); } },1000);
}

// Reset
function fullReset(){
  stopMatchTimer();
  state = {
    mode: 'indoor', timed:false, matchSeconds:20*60, setIndex:0, sets:[], A:{name:'Team A', points:0, sets:0, timeouts:2, color:'#1E88E5'}, B:{name:'Team B', points:0, sets:0, timeouts:2, color:'#E53935'}, serve:'A', inBreak:false, breakSeconds:120, viewOnly:false, liveRoom:null, lastUpdate:Date.now()
  };
  save(); refreshUI(); showFs('Reset', '<div>Match reset.</div>','success');
}

// Match summary
function showMatchSummary(winnerName){
  const setsHtml = state.sets.map((s,i)=>`<div>Set ${i+1}: ${s.A} – ${s.B}</div>`).join('');
  showFs('Match Summary', `<div><strong>Winner: ${winnerName}</strong><div>${setsHtml}</div></div>`, 'success');
  celebrate('match');
}

// Confetti (simple)
function celebrate(kind){
  const canvas = elems.confetti; if(!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight;
  const parts = []; for(let i=0;i<120;i++) parts.push({x: canvas.width/2, y: canvas.height/3, vx:(Math.random()-0.5)*8, vy:(Math.random()*-6)-2, r:2+Math.random()*4, c: ['#E53935','#1E88E5','#43A047','#FBC02D'][Math.floor(Math.random()*4)] });
  let t=0; function tick(){ t++; ctx.clearRect(0,0,canvas.width,canvas.height); parts.forEach(p=>{ p.vy += 0.2; p.x += p.vx; p.y += p.vy; ctx.fillStyle = p.c; ctx.fillRect(p.x,p.y,p.r,p.r); }); if(t<200) requestAnimationFrame(tick); }
  tick();
}

// Live / Firestore syncing
let liveUnsub = null;
async function createRoom(){
  if(!db){ showFs('Firestore not configured', '<div>Add Firebase config and include SDK to enable live mode.</div>','error'); return; }
  const code = Math.random().toString(36).slice(2,8).toUpperCase();
  const doc = db.collection('vb_rooms').doc(code);
  await doc.set({ state, created: firebase.firestore.FieldValue.serverTimestamp() });
  state.liveRoom = code; save();
  // start pushing updates
  liveUnsub = doc.onSnapshot(snap=>{ /* no-op for host */ });
  showFs('Live room created', `<div>Room code: <strong>${code}</strong><br>Share URL: <a href="${location.origin+location.pathname}?match=${code}" target="_blank">${location.origin+location.pathname}?match=${code}</a></div>`, 'success');
  // ensure pushLive runs on save
  pushLive();
}
function pushLive(){
  if(!db || !state.liveRoom) return;
  const doc = db.collection('vb_rooms').doc(state.liveRoom);
  doc.set({ state, updated: firebase.firestore.FieldValue.serverTimestamp() }).catch(e=> console.warn('pushLive failed', e));
}
function joinRoom(code){
  if(!db){ showFs('Firestore not configured', '<div>Add Firebase config and include SDK to enable live mode.</div>','error'); return; }
  const doc = db.collection('vb_rooms').doc(code);
  if(liveUnsub) liveUnsub(); // unsubscribe previous
  liveUnsub = doc.onSnapshot(snap=>{
    if(!snap.exists){ showFs('Room not found', `<div>No room with code ${code}</div>`,'error'); return; }
    const remote = snap.data().state;
    // update local UI to match remote and become view-only
    state = Object.assign(state, remote, { viewOnly:true, liveRoom:code });
    refreshUI(); save();
  });
  showFs('Viewer mode', `<div>Joined viewer room: ${code}</div>`,'info');
}

// Coin toss
function coinToss(){ const r = Math.random()<0.5? 'A':'B'; state.serve = r; elems.coinResult.textContent = r==='A'? `${state.A.name} wins` : `${state.B.name} wins`; refreshUI(); save(); }

// Event binding
function bindUI(){
  // mode chips
  document.querySelectorAll('#modeChips .chip').forEach(btn=> btn.addEventListener('click', ()=>{ state.mode = btn.dataset.mode; save(); refreshUI(); }));
  document.querySelectorAll('#timedChips .chip').forEach(btn=> btn.addEventListener('click', ()=>{ state.timed = (btn.dataset.timed==='true'); if(state.timed) startMatchTimer();
    // force a periodic push while running
    if(state.liveRoom){ setInterval(()=>{ if(state.liveRoom) pushLive(); },5000); } else stopMatchTimer(); save(); refreshUI(); }));
  elems.startBtn && elems.startBtn.addEventListener('click', ()=>{
    // initialize match
    state.A.name = document.getElementById('teamAName').value || state.A.name;
    state.B.name = document.getElementById('teamBName').value || state.B.name;
    // apply colors from pickers if present
    const ca = document.getElementById('colorA'); const cb = document.getElementById('colorB');
    if(ca) state.A.color = ca.value; if(cb) state.B.color = cb.value;
    state.A.points = 0; state.B.points = 0; state.A.timeouts = 2; state.B.timeouts = 2; state.setIndex = 0; state.sets=[];
    state.matchSeconds = toSecs(document.getElementById('matchTime').value || '20:00');
    state.viewOnly = false;
    refreshUI(); applyColors(); save();
    // hide setup controls (color pickers and inputs) by adding class 'in-match' to body
    document.body.classList.add('in-match');
    // show board
    elems.board && elems.board.classList.remove('hidden');
    if(state.timed) startMatchTimer();
    // force a periodic push while running
    if(state.liveRoom){ setInterval(()=>{ if(state.liveRoom) pushLive(); },5000); }
  });
  // halves scoring
  elems.leftHalf && elems.leftHalf.addEventListener('click', ()=> incScore('A'));
  elems.rightHalf && elems.rightHalf.addEventListener('click', ()=> incScore('B'));
  // timeouts
  elems.toA && elems.toA.addEventListener('click', ()=> takeTimeout('A'));
  elems.toB && elems.toB.addEventListener('click', ()=> takeTimeout('B'));
  // reset
  elems.resetBtn && elems.resetBtn.addEventListener('click', ()=> { if(confirm('Reset match?')) fullReset(); });
  // coin
  elems.coinBtn && elems.coinBtn.addEventListener('click', coinToss);
  // live
  elems.liveOpen && elems.liveOpen.addEventListener('click', ()=> createRoom());
  // URL auto-join
  const params = new URL(location.href).searchParams;
  if(params.get('match')){ joinRoom(params.get('match')); state.viewOnly = true; refreshUI(); }
  // team name inputs update live UI
  document.getElementById('teamAName').addEventListener('input', e=>{ state.A.name = e.target.value; save(); refreshUI(); });
  document.getElementById('teamBName').addEventListener('input', e=>{ state.B.name = e.target.value; save(); refreshUI(); });
  // color pickers
  const colorA = document.getElementById('colorA'); const colorB = document.getElementById('colorB');
  if(colorA){ colorA.addEventListener('input', e=>{ state.A.color = e.target.value; save(); applyColors(); }); colorA.value = state.A.color || colorA.value; }
  if(colorB){ colorB.addEventListener('input', e=>{ state.B.color = e.target.value; save(); applyColors(); }); colorB.value = state.B.color || colorB.value; }
}



function applyColors(){
  try{
    const left = document.getElementById('leftHalf');
    const right = document.getElementById('rightHalf');
    if(left) { left.style.background = state.A.color; left.style.color = contrastColor(state.A.color); }
    if(right){ right.style.background = state.B.color; right.style.color = contrastColor(state.B.color); }
    // tint the setup inputs if present
    const teamANameInput = document.getElementById('teamAName');
    const teamBNameInput = document.getElementById('teamBName');
    if(teamANameInput) { teamANameInput.classList.add('tinted'); teamANameInput.style.background = state.A.color; teamANameInput.style.color = contrastColor(state.A.color); }
    if(teamBNameInput) { teamBNameInput.classList.add('tinted'); teamBNameInput.style.background = state.B.color; teamBNameInput.style.color = contrastColor(state.B.color); }
    // timeout dots coloring
    const dotsA = document.getElementById('toDotsA'); const dotsB = document.getElementById('toDotsB');
    if(dotsA){ dotsA.querySelectorAll('.dot').forEach(d=> d.style.background = state.A.color); }
    if(dotsB){ dotsB.querySelectorAll('.dot').forEach(d=> d.style.background = state.B.color); }
  }catch(e){ console.warn('applyColors failed', e); }
}



// Mode selection logic
const welcomeScreen = document.getElementById('welcomeScreen');
const modeOpBtn = document.getElementById('modeOperator');
const modeViewBtn = document.getElementById('modeViewer');
const themeToggle = document.getElementById('themeToggle');

function showScreen(id){
  document.querySelectorAll('main.screen,section.screen').forEach(el=> el.classList.add('hidden'));
  const t = document.getElementById(id); if(t) t.classList.remove('hidden');
}

if(modeOpBtn){
  modeOpBtn.addEventListener('click', ()=>{
    showScreen('setup'); // assume operator starts at setup
  });
}
if(modeViewBtn){
  modeViewBtn.addEventListener('click', ()=>{
    showScreen('viewerJoin');
  });
}
if(themeToggle){
  themeToggle.addEventListener('click', ()=>{
    document.body.classList.toggle('light');
  });
}


// Viewer join logic
const viewerJoinBtn = document.getElementById('viewerJoinBtn');
const viewerCodeInput = document.getElementById('viewerCode');
if(viewerJoinBtn){
  viewerJoinBtn.addEventListener('click', ()=>{
    const code = viewerCodeInput.value.trim().toUpperCase();
    if(!code) return;
    const db = firebase.firestore();
    const docRef = db.collection('vb_rooms').doc(code);
    docRef.onSnapshot(snap=>{
      if(snap.exists){
        const data = snap.data();
        state = Object.assign(state, data);
        showScreen('board');
        refreshUI(); applyColors();
      }else{
        alert('Room not found');
      }
    });
  });
}

// Boot
loadState(); bindUI(); refreshUI(); applyColors();

// expose for debugging
window.VB = { state, incScore, takeTimeout, startMatchTimer, stopMatchTimer, createRoom, joinRoom, pushLive };
