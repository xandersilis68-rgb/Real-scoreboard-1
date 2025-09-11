// viewer.js — subscribes read-only to a Firestore room and updates the scoreboard
(function(){
  function $(s){return document.querySelector(s);}
  let room = null;
  const joinBtn = $('#joinBtn');
  const joinCodeInput = $('#joinCode');
  const joinScreen = $('#joinScreen');
  const viewerBoard = $('#viewerBoard');
  const logoAImg = $('#logoAImg'); const logoBImg = $('#logoBImg');
  const nameA = $('#nameA'); const nameB = $('#nameB');
  const scoreA = $('#scoreA'); const scoreB = $('#scoreB');
  const toDotsA = $('#toDotsA'); const toDotsB = $('#toDotsB');
  const leftHalf = $('#leftHalf'); const rightHalf = $('#rightHalf');

  function setDots(el, n, color){
    el.innerHTML = '';
    for(let i=0;i< (n||0);i++){ const span = document.createElement('span'); span.className='dot'; span.style.background = color||'#888'; el.appendChild(span); }
  }

  function applyState(s){
    try{
      if(!s) return;
      const A = s.A||{}; const B = s.B||{};
      nameA.textContent = A.name||'Team A'; nameB.textContent = B.name||'Team B';
      scoreA.textContent = A.points||0; scoreB.textContent = B.points||0;
      // colors
      if(A.color) { leftHalf.style.background = A.color; leftHalf.style.color = (getContrast(A.color)); }
      if(B.color) { rightHalf.style.background = B.color; rightHalf.style.color = (getContrast(B.color)); }
      setDots(toDotsA, A.timeouts, A.color); setDots(toDotsB, B.timeouts, B.color);
      if(A.logo) logoAImg.src = A.logo; if(B.logo) logoBImg.src = B.logo;
    }catch(e){ console.warn(e); }
  }

  function getContrast(hex){
    try{ hex=hex.replace('#',''); const r=parseInt(hex.substr(0,2),16), g=parseInt(hex.substr(2,2),16), b=parseInt(hex.substr(4,2),16); return (0.299*r+0.587*g+0.114*b)>150 ? '#111':'#fff'; }catch(e){ return '#fff'; }
  }

  function joinRoom(code){
    if(!code) return;
    if(!window.firebase || !firebase.firestore){ alert('Firestore not configured'); return; }
    room = code.toUpperCase();
    const db = firebase.firestore();
    const doc = db.collection('vb_rooms').doc(room);
    // subscribe
    const unsub = doc.onSnapshot(snapshot=>{
      if(!snapshot.exists){ alert('Room not found: ' + room); return; }
      const data = snapshot.data().state || snapshot.data();
      // show board and hide join screen
      joinScreen.classList.add('hidden'); viewerBoard.classList.remove('hidden');
      applyState(data);
    }, err=>{ console.error('snapshot error', err); alert('Error reading room'); });
  }

  joinBtn.addEventListener('click', ()=> joinRoom(joinCodeInput.value));
  joinCodeInput.addEventListener('keyup', (e)=>{ if(e.key==='Enter') joinRoom(joinCodeInput.value); });

})();