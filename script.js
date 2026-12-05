/* script.js — semua logika game: setup, pick, lelang, hasil.
   Data kartunya ada di data.js, tampilannya di style.css, kerangka layarnya di index.html. */
"use strict";
/* ================= STATE: variabel global & setting game ================= */
var START_COINS = 200, SLOTS = 4, AUCTION_SECONDS = 15;
var G = null; // data game yang lagi jalan (pemain, kartu, bid, dll)
var setupCount = 2;
var setupMode = "hotseat"; // "hotseat" = gantian di satu HP, "bot" = lawan bot
var setupBots = 1;
var BOT_NAMES = ["Bot Riko","Bot Salsa","Bot Damar","Bot Nadia"];
var setupThemeIdx = Math.floor(Math.random()*THEMES.length);
var poolFilter = "all";
var poolReturn = "setup"; // pool dibuka dari mana: "setup" atau "auction" (buat tau tombol kembali ke mana)
var previewPool = null;
var timerId = null, timerLeft = 0;
var botTimerId = null;
var pickSelected = null; // index kartu di pool yang lagi diklik pemain di layar pick
var handoffMode = "auction"; // layar oper HP ini buat lanjut ke "auction" atau "pick"
var PICK_ROUNDS = ["bronze","silver","gold","gold"]; // 4 ronde pick = 4 slot: Bronze, Silver, Gold, Gold. Tiap ronde cuma boleh pilih 1 kartu

function totalPlayersSetup(){ return setupMode==="bot" ? 1+setupBots : setupCount }
function poolSizes(n){
  // kartu di pool dipotong sesuai jumlah pemain: cukup buat ngisi semua slot + dikit cadangan kalau ada kartu hangus
  return { bronze: n+2, silver: n+2, gold: n*2+2 };
}
function poolTotal(n){ var s=poolSizes(n); return s.bronze+s.silver+s.gold }
function buildPool(theme, n){
  var sizes = poolSizes(n);
  var pool = [];
  ["bronze","silver","gold"].forEach(function(t){
    var items = theme.items.filter(function(x){return x.t===t}).slice();
    items.sort(function(a,b){return b.p-a.p});
    var best = items[0]; // kartu terkuat di tiap tier pasti masuk pool, sisanya diacak
    var rest = shuffle(items.slice(1));
    var picked = [best].concat(rest.slice(0, Math.max(0, sizes[t]-1)));
    shuffle(picked);
    picked.forEach(function(x){ pool.push({n:x.n,s:x.s,p:x.p,t:x.t,takenBy:null,best:(x===best)}); });
  });
  return pool;
}

function $(id){return document.getElementById(id)}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
function initials(name){
  var parts = name.replace(/[()]/g,"").split(/\s+/).filter(Boolean);
  if(parts.length===1) return parts[0].slice(0,2).toUpperCase();
  return (parts[0][0]+parts[parts.length-1][0]).toUpperCase();
}
function tierLabel(t){return t==="gold"?"GOLD":(t==="silver"?"SILVER":"BRONZE")}
function totalPower(pl){return pl.slots.reduce(function(s,c){return s+c.p},0)}
function show(id){
  var screens=document.querySelectorAll(".screen");
  for(var i=0;i<screens.length;i++) screens[i].classList.remove("active");
  $(id).classList.add("active");
  window.scrollTo(0,0);
}
function setPhase(t){$("phaseText").textContent=t}

/* ================= CARDS: bikin tampilan kartu ================= */
function cardHTML(c, opts){
  opts = opts||{};
  var taken = "";
  if(c.takenBy!==null && c.takenBy!==undefined){
    if(c.takenBy==="dead") taken = '<div class="taken-tag dead"><span>Hangus</span></div>';
    else taken = '<div class="taken-tag"><span>Punya '+escapeHTML(G.players[c.takenBy].name)+'</span></div>';
  }
  // Power kartu nggak boleh muncul di layar manapun selama main. c.p cuma dipakai diam-diam buat nentuin juara.
  // Label BEST juga disembunyiin. Pemain harus nebak sendiri kartu mana yang paling kuat di tier-nya.
  return '<div class="dcard tier-'+c.t+(c.takenBy!=null?' taken':'')+'">'
    + '<div class="art"><span class="tier-tag">'+tierLabel(c.t)+'</span>'
    + '<span class="mono">'+initials(c.n)+'</span></div>'
    + taken
    + '<div class="cname"><b>'+escapeHTML(c.n)+'</b><span>'+escapeHTML(c.s)+'</span></div></div>';
}
function escapeHTML(s){return String(s).replace(/[&<>"']/g,function(m){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]})}

/* ================= PLAYERS STRIP: bar info pemain ================= */
function playersHTML(activeIdx){
  var html = '<div class="players n'+G.players.length+'">';
  G.players.forEach(function(pl,i){
    var slots="";
    for(var k=0;k<SLOTS;k++){
      var c = pl.slots[k];
      if(c) slots += '<div class="slot filled f-'+c.t+'"><span class="s-pwr">'+initials(c.n)+'</span><span class="s-nm">'+escapeHTML(c.n)+'</span></div>';
      else slots += '<div class="slot"><span class="s-empty">SLOT '+(k+1)+'</span></div>';
    }
    html += '<div class="pcard'+(i===activeIdx?' turn':'')+'">'
      + '<div class="p-head"><span class="avatar av-'+i+'">'+initials(pl.name)+'</span>'
      + '<span class="p-name">'+escapeHTML(pl.name)+(pl.isBot?'<span class="bot-tag">BOT</span>':'')+'</span>'
      + '<span class="p-coin"><span class="coin-ic"></span>'+pl.coins+'</span></div>'
      + '<div class="slots">'+slots+'</div>'
      + '<div class="p-total"><span>Kartu</span><b>'+pl.slots.length+' dari '+SLOTS+'</b></div></div>';
  });
  return html + '</div>';
}

/* ================= SETUP: layar awal ================= */
function renderSetupTheme(){
  var t = THEMES[setupThemeIdx];
  $("themeName").textContent = t.name;
  $("themeSub").textContent = t.sub;
}
function renderTierLegend(){
  var n = totalPlayersSetup(); var s = poolSizes(n);
  $("rulePool").textContent = poolTotal(n);
  $("tierLegend").innerHTML =
      '<span class="tier-pill"><span class="dot dot-b"></span>Bronze • '+s.bronze+'</span>'
    + '<span class="tier-pill"><span class="dot dot-s"></span>Silver • '+s.silver+'</span>'
    + '<span class="tier-pill"><span class="dot dot-g"></span>Gold • '+s.gold+'</span>';
}
function renderNameInputs(){
  var box = $("nameInputs"); box.innerHTML="";
  var humanCount = setupMode==="bot" ? 1 : setupCount;
  for(var i=0;i<humanCount;i++){
    var row=document.createElement("div"); row.className="name-row";
    row.innerHTML = '<span class="avatar av-'+i+'">P'+(i+1)+'</span>';
    var inp=document.createElement("input");
    inp.className="txt-in"; inp.type="text"; inp.maxLength=16;
    inp.placeholder="Nama pemain "+(i+1);
    inp.value = ["Pemain 1","Pemain 2","Pemain 3"][i];
    inp.id="nameIn"+i;
    row.appendChild(inp); box.appendChild(row);
  }
  if(setupMode==="bot"){
    for(var b=0;b<setupBots;b++){
      var brow=document.createElement("div"); brow.className="name-row";
      brow.innerHTML = '<span class="avatar av-'+(1+b)+'">B</span><div class="bot-note">'+escapeHTML(BOT_NAMES[b])+'<span class="bot-tag">BOT</span></div>';
      box.appendChild(brow);
    }
  }
  renderTierLegend();
}
$("modeSeg").addEventListener("click",function(e){
  var b=e.target.closest("button"); if(!b) return;
  setupMode = b.getAttribute("data-mode");
  $("modeSeg").querySelectorAll("button").forEach(function(x){x.classList.toggle("on",x===b)});
  $("countWrap").classList.toggle("hidden", setupMode==="bot");
  $("botWrap").classList.toggle("hidden", setupMode!=="bot");
  previewPool=null;
  renderNameInputs();
});
$("botSeg").addEventListener("click",function(e){
  var b=e.target.closest("button"); if(!b) return;
  setupBots = parseInt(b.getAttribute("data-bots"),10);
  $("botSeg").querySelectorAll("button").forEach(function(x){x.classList.toggle("on",x===b)});
  previewPool=null;
  renderNameInputs();
});
$("countSeg").addEventListener("click",function(e){
  var b=e.target.closest("button"); if(!b) return;
  setupCount = parseInt(b.getAttribute("data-n"),10);
  var btns=$("countSeg").querySelectorAll("button");
  btns.forEach(function(x){x.classList.toggle("on",x===b)});
  previewPool=null;
  renderNameInputs();
});
$("btnReroll").addEventListener("click",function(){
  var next; do{ next=Math.floor(Math.random()*THEMES.length) }while(next===setupThemeIdx && THEMES.length>1);
  setupThemeIdx=next; previewPool=null; renderSetupTheme();
});
$("btnPeekPool").addEventListener("click",function(){
  poolReturn="setup"; poolFilter="all"; renderPoolPreview(); show("screen-pool"); setPhase("Lihat kartu");
});
function startGame(){
  var theme = THEMES[setupThemeIdx];
  var players=[];
  if(setupMode==="bot"){
    var v = $("nameIn0").value.trim();
    players.push({name: v||"Pemain 1", coins:START_COINS, slots:[], isBot:false});
    for(var b=0;b<setupBots;b++) players.push({name:BOT_NAMES[b], coins:START_COINS, slots:[], isBot:true});
  } else {
    for(var i=0;i<setupCount;i++){
      var vv = $("nameIn"+i).value.trim();
      players.push({name: vv||("Pemain "+(i+1)), coins:START_COINS, slots:[], isBot:false});
    }
  }
  var pool = buildPool(theme, players.length);
  G = { theme:theme, players:players, pool:pool, cardIdx:0, bids:[], bidderOrder:[], turnPos:0, bidValue:1, auctionNo:0, mode:setupMode,
    rounds:PICK_ROUNDS.slice(), roundIdx:0, pending:[], picks:{}, pickQueue:[], pickPos:0, contestQueue:[], contestIdx:0, inContest:false, isRepick:false, lastPickFree:[], lastPickContested:[] };
  $("phaseChip").childNodes[0].textContent = setupMode==="bot" ? "Lawan bot " : "1 HP gantian ";
  startPickRound(false);
}
$("btnStart").addEventListener("click",startGame);

/* ================= POOL SCREEN: layar lihat daftar kartu ================= */
function poolCounts(pool){
  return { all:pool.length,
    bronze:pool.filter(function(c){return c.t==="bronze"}).length,
    silver:pool.filter(function(c){return c.t==="silver"}).length,
    gold:pool.filter(function(c){return c.t==="gold"}).length };
}
function renderPool(pool, title, desc){
  $("poolTitle").textContent = title;
  $("poolKicker").textContent = "Kartu • "+(G?G.theme.name:THEMES[setupThemeIdx].name);
  var cnt = poolCounts(pool);
  var tabs=[["all","ALL"],["gold","GOLD"],["silver","SILVER"],["bronze","BRONZE"]];
  $("poolTabs").innerHTML = tabs.map(function(tb){
    return '<button type="button" data-f="'+tb[0]+'" class="'+(poolFilter===tb[0]?'on':'')+'">'+tb[1]+'<span class="cnt">'+cnt[tb[0]]+'</span></button>';
  }).join("");
  var body="";
  var tiers = poolFilter==="all" ? ["bronze","silver","gold"] : [poolFilter];
  // urutan tab-nya gold/silver/bronze, tapi section kartunya mulai dari bronze dulu (sesuai urutan draft)
  tiers.forEach(function(t){
    var cards = pool.filter(function(c){return c.t===t});
    if(!cards.length) return;
    body += '<div class="pool-sec"><span class="dot dot-'+(t==="bronze"?"b":t==="silver"?"s":"g")+'"></span>'+tierLabel(t)+' <small>'+cards.length+' kartu</small></div>';
    // Urutan tampil diacak tiap renderPool dipanggil. Yang diacak salinannya (slice),
    // jadi urutan & data asli pool (power/tier) nggak ikut berubah.
    var displayCards = shuffle(cards.slice());
    body += '<div class="pool-grid">'+displayCards.map(function(c){return cardHTML(c)}).join("")+'</div>';
  });
  $("poolBody").innerHTML = body || '<p class="muted">Tidak ada kartu di sini.</p>';
}
function renderPoolPreview(){
  var theme = THEMES[setupThemeIdx];
  var n = totalPlayersSetup();
  if(!previewPool) previewPool = buildPool(theme, n);
  var s = poolSizes(n);
  renderPool(previewPool, theme.name, "");
}
$("poolTabs").addEventListener("click",function(e){
  var b=e.target.closest("button"); if(!b) return;
  poolFilter=b.getAttribute("data-f");
  if(poolReturn==="setup") renderPoolPreview();
  else renderPool(G.pool, G.theme.name, poolStatusText());
});
function poolStatusText(){
  return "";
}
$("btnPoolBack").addEventListener("click",function(){
  if(poolReturn==="auction" && G){ show("screen-auction"); setPhase("Rebutan"); startAuctionClock(); }
  else { show("screen-setup"); setPhase("Mulai"); }
});
$("btnViewPool").addEventListener("click",function(){
  pauseAuctionClock(); poolReturn="auction"; poolFilter="all";
  renderPool(G.pool, G.theme.name, poolStatusText());
  show("screen-pool"); setPhase("Lihat kartu");
});

/* ================= PICK FLOW: tahap pilih kartu diam-diam ================= */
function roundTier(){ return G.rounds[G.roundIdx] }
function roundStepsHTML(){
  var html="";
  G.rounds.forEach(function(t,i){
    var cls = i<G.roundIdx ? "done" : (i===G.roundIdx ? "on" : "");
    html += '<span class="round-step '+cls+'">R'+(i+1)+' • '+tierLabel(t)+'</span>';
  });
  return html;
}
function availableForTier(t){
  var out=[];
  G.pool.forEach(function(c,i){ if(c.t===t && c.takenBy===null) out.push(i); });
  return out;
}
function startPickRound(isRepick){
  stopTimer(); stopBotTimer();
  if(G.roundIdx>=G.rounds.length){ showResult(); return; }
  if(!isRepick){
    G.pending = G.players.map(function(_,i){return i});
    G.isRepick = false;
  }
  if(availableForTier(roundTier()).length===0){ G.pending=[]; nextPickRound(); return; }
  startPickSubphase();
}
function startPickSubphase(){
  if(availableForTier(roundTier()).length===0){ G.pending=[]; nextPickRound(); return; }
  G.picks = {};
  G.pickQueue = G.pending.slice();
  G.pickPos = 0;
  nextPickTurn();
}
function botPickFor(pl, tier){
  var avail = availableForTier(tier);
  if(!avail.length) return null;
  var sorted = avail.slice().sort(function(a,b){return G.pool[b].p-G.pool[a].p});
  var r = Math.random();
  var chosen;
  if(r<0.5 || sorted.length===1) chosen = sorted[0];
  else if(r<0.8) chosen = sorted[Math.min(sorted.length-1, 1+Math.floor(Math.random()*Math.min(2,sorted.length-1)))];
  else chosen = avail[Math.floor(Math.random()*avail.length)];
  return chosen;
}
function nextPickTurn(){
  if(G.pickPos>=G.pickQueue.length){ resolvePicks(); return; }
  var idx = G.pickQueue[G.pickPos];
  var pl = G.players[idx];
  if(pl.isBot){
    G.picks[idx] = botPickFor(pl, roundTier());
    G.pickPos++;
    nextPickTurn();
    return;
  }
  if(G.mode==="bot"){
    renderPick();
    show("screen-pick"); setPhase(G.isRepick ? "Pilih lagi" : "Pilih kartu");
    return;
  }
  handoffMode = "pick";
  pauseAuctionClock();
  $("handoffAvatar").innerHTML = '<span class="avatar av-'+idx+'" style="margin:0 auto">'+initials(pl.name)+'</span>';
  $("handoffTitle").textContent = "Giliran "+pl.name;
  var tier = roundTier();
  $("handoffText").innerHTML = "Serahkan HP ke <b>"+escapeHTML(pl.name)+"</b>.<br><br>Pilih 1 kartu "+tierLabel(tier)+", diam-diam saja biar tidak ketahuan lawan."+(G.isRepick?"<br><br>Kamu kalah rebutan tadi, jadi sekarang pilih kartu "+tierLabel(tier)+" yang lain.":"");
  show("screen-handoff"); setPhase("Gantian HP");
}
function renderPick(){
  var idx = G.pickQueue[G.pickPos];
  var pl = G.players[idx];
  var tier = roundTier();
  pickSelected = null;
  $("pickPlayers").innerHTML = playersHTML(idx);
  $("pickSteps").innerHTML = roundStepsHTML();
  $("pickKicker").textContent = (G.isRepick ? "Pilih lagi • " : "Pilih kartu • ")+tierLabel(tier)+" • Ronde "+(G.roundIdx+1)+" dari 4";
  $("pickTitle").textContent = G.isRepick ? "Pilih kartu "+tierLabel(tier)+" lain" : "Pilih 1 kartu "+tierLabel(tier);
  $("pickDesc").innerHTML = G.isRepick ? "Kamu kalah rebutan tadi.<br>Sekarang pilih kartu lain di level ini." : "Ketuk 1 kartu untuk memilih.<br><br>Kalau cuma kamu yang memilihnya, kartu itu langsung jadi milikmu.<br>Kalau ada yang memilih juga, kalian rebutan lewat bid.";
  $("pickBanner").innerHTML = '<span class="avatar av-'+idx+'">'+initials(pl.name)+'</span><div><b>'+escapeHTML(pl.name)+', giliranmu memilih</b><span>Coin: '+pl.coins+' • Kartu: '+pl.slots.length+' dari '+SLOTS+'</span></div>';
  var avail = availableForTier(tier);
  // Posisi kartu diacak, jadi urutannya nggak bisa dijadiin petunjuk kekuatan. Pemain milih murni dari tebakan sendiri.
  var shuffledAvail = shuffle(avail.slice());
  $("pickGrid").innerHTML = shuffledAvail.map(function(pi){
    var c = G.pool[pi];
    // kartu digambar tanpa overlay "sudah diambil" (di sini semua masih tersedia), terus dikasih penanda bisa-diklik lewat wrapper
    return '<div data-pick="'+pi+'" role="button" tabindex="0" aria-label="Pilih '+escapeHTML(c.n)+'">'+cardHTML({n:c.n,s:c.s,p:c.p,t:c.t,takenBy:null,best:c.best})+'</div>';
  }).join("");
  // kasih tanda ke elemen grid biar bisa diklik
  var kids = $("pickGrid").children;
  for(var k=0;k<kids.length;k++){ var dc = kids[k].querySelector(".dcard"); if(dc) dc.classList.add("selectable"); }
  $("pickSelectedInfo").textContent = "Ketuk 1 kartu untuk memilih.";
  $("btnConfirmPick").disabled = true;
}
$("pickGrid").addEventListener("click",function(e){
  var el = e.target.closest("[data-pick]"); if(!el) return;
  pickSelected = parseInt(el.getAttribute("data-pick"),10);
  var kids = $("pickGrid").children;
  for(var k=0;k<kids.length;k++){
    var dc = kids[k].querySelector(".dcard"); if(!dc) continue;
    dc.classList.toggle("selected", parseInt(kids[k].getAttribute("data-pick"),10)===pickSelected);
  }
  var c = G.pool[pickSelected];
  $("pickSelectedInfo").textContent = "Kamu memilih "+c.n+".";
  $("btnConfirmPick").disabled = false;
});
$("btnConfirmPick").addEventListener("click",function(){
  if(pickSelected===null) return;
  var idx = G.pickQueue[G.pickPos];
  G.picks[idx] = pickSelected;
  pickSelected = null;
  G.pickPos++;
  nextPickTurn();
});
function resolvePicks(){
  var groups = {}; // peta: index kartu di pool -> daftar index pemain yang milih kartu itu
  Object.keys(G.picks).forEach(function(k){
    var pi = G.picks[k]; if(pi===null || pi===undefined) return;
    if(!groups[pi]) groups[pi]=[];
    groups[pi].push(parseInt(k,10));
  });
  var free=[], contested=[];
  Object.keys(groups).forEach(function(piStr){
    var pi = parseInt(piStr,10);
    if(groups[pi].length===1) free.push({cardIdx:pi, players:groups[pi]});
    else contested.push({cardIdx:pi, players:groups[pi]});
  });
  // kartu yang cuma dipilih satu orang: langsung gratis buat dia, nggak perlu rebutan
  free.forEach(function(f){
    var pi = f.players[0]; var c = G.pool[f.cardIdx];
    G.players[pi].slots.push(c); c.takenBy = pi;
    G.pending = G.pending.filter(function(x){return x!==pi});
  });
  G.lastPickFree = free;
  G.lastPickContested = contested;
  G.contestQueue = contested.map(function(ct){return {cardIdx:ct.cardIdx, contenders:ct.players.slice()}});
  G.contestIdx = 0;
  renderPickResult();
  show("screen-pick-result"); setPhase("Hasil pilihan");
}
function renderPickResult(){
  var tier = roundTier();
  $("pickResultKicker").textContent = (G.isRepick?"Hasil Pilihan Ulang • ":"Hasil Pilihan • ")+tierLabel(tier)+" • Ronde "+(G.roundIdx+1);
  $("pickResultTitle").textContent = "Hasil pilihan";
  var hasContest = G.lastPickContested.length>0;
  $("pickResultSub").textContent = hasContest ? "Ada yang pilih kartu yang sama nih. Rebutan lewat bid!" : (G.pending.length===0 ? "Semua memilih kartu yang berbeda, jadi semua langsung dapat kartunya." : "Yang pilihannya tidak samaan sudah dapat kartu. Yang belum dapat, memilih lagi.");
  var html="";
  // tampilin semua pilihan di ronde ini, urut sesuai pemain
  var rows = Object.keys(G.picks).map(function(k){return parseInt(k,10)}).sort(function(a,b){return a-b});
  rows.forEach(function(pi){
    var cardIdx = G.picks[pi]; if(cardIdx===null||cardIdx===undefined) return;
    var c = G.pool[cardIdx];
    var isContested = G.lastPickContested.some(function(ct){return ct.cardIdx===cardIdx});
    var status = isContested ? '<span style="color:#111111">Direbutkan lewat bid</span>' : '<span style="color:var(--green-deep)">Langsung dapat</span>';
    html += '<div class="pick-row '+(isContested?'contested':'free')+'"><span class="avatar av-'+pi+'" style="width:36px;height:36px;flex-basis:36px;font-size:14px">'+initials(G.players[pi].name)+'</span><div style="min-width:0"><div class="pr-card">'+escapeHTML(G.players[pi].name)+(G.players[pi].isBot?'<span class="bot-tag">BOT</span>':'')+'</div><div class="muted" style="font-size:13px;font-weight:600">'+escapeHTML(c.n)+' • '+tierLabel(c.t)+'</div></div><div class="pr-status">'+status+'</div></div>';
  });
  // bot atau pemain yang pilihannya nggak kecatat (misal pool udah habis). Cuma buat jaga-jaga
  $("pickSummary").innerHTML = html || '<p class="muted">Tidak ada pick.</p>';
  $("pickResultPlayers").innerHTML = playersHTML(-1);
  var btn = $("btnPickResultNext");
  if(hasContest) btn.textContent = "Mulai rebutan";
  else if(G.pending.length>0) btn.textContent = "Pilih lagi";
  else btn.textContent = (G.roundIdx+1>=G.rounds.length) ? "Lihat hasil" : "Lanjut ke ronde "+tierLabel(G.rounds[G.roundIdx+1]);
}
$("btnPickResultNext").addEventListener("click",function(){
  if(G.contestQueue && G.contestQueue.length>0){ startNextContest(); return; }
  if(G.pending.length>0){ G.isRepick = true; startPickSubphase(); return; }
  nextPickRound();
});
function nextPickRound(){
  G.roundIdx++;
  G.isRepick = false;
  G.contestQueue = []; G.contestIdx = 0; G.inContest = false;
  if(G.roundIdx>=G.rounds.length){ showResult(); return; }
  startPickRound(false);
}
function startNextContest(){
  if(G.contestIdx>=G.contestQueue.length){
    G.inContest = false;
    // semua rebutan udah kelar. Yang masih "pending" berarti kalah bid, jadi wajib pilih lagi di tier yang sama
    if(G.pending.length>0){
      if(availableForTier(roundTier()).length===0){ G.pending=[]; nextPickRound(); return; }
      G.isRepick = true;
      // nggak pakai layar hasil pick buat info singkat, langsung masuk pick ulang per pemain (nanti dijelasin di layar oper HP)
      startPickSubphase();
      return;
    }
    nextPickRound();
    return;
  }
  var contest = G.contestQueue[G.contestIdx];
  G.inContest = true;
  G.cardIdx = contest.cardIdx;
  G.auctionNo = (G.auctionNo||0)+1;
  G.bids = G.players.map(function(){return null});
  G.out = G.players.map(function(){return false});
  G.bidderOrder = contest.contenders.slice();
  G.turnPos = 0;
  timerLeft = AUCTION_SECONDS*10;
  startTurn();
}

/* ================= AUCTION FLOW: tahap lelang kartu rebutan ================= */
function currentCard(){ return G.pool[G.cardIdx] }
function phaseCap(t){ return t==="bronze" ? 2 : (t==="silver" ? 3 : SLOTS) }
function phaseOpen(t){
  var cap = phaseCap(t);
  return G.players.some(function(p){ return p.slots.length < cap });
}
function findNextCardIdx(){
  for(var i=G.cardIdx;i<G.pool.length;i++){
    var c=G.pool[i];
    if(c.takenBy!==null) continue;
    if(phaseOpen(c.t)) return i;
  }
  return -1;
}
function eligibleBidders(){
  var cap = phaseCap(currentCard().t);
  var order=[];
  for(var k=0;k<G.players.length;k++){
    var i=(((G.auctionNo||1)-1)+k)%G.players.length;
    if(G.players[i].slots.length<cap) order.push(i);
  }
  return order;
}
function nextCard(){
  stopTimer(); stopBotTimer();
  var idx = findNextCardIdx();
  if(idx<0){ showResult(); return; }
  G.cardIdx = idx;
  G.auctionNo = (G.auctionNo||0)+1;
  G.bids = G.players.map(function(){return null}); // bid terakhir tiap pemain. null = belum pernah bid di kartu ini
  G.out = G.players.map(function(){return false}); // true = udah Pass, jadi keluar dari lelang kartu ini
  G.bidderOrder = eligibleBidders();
  G.turnPos = 0;
  timerLeft = AUCTION_SECONDS*10; // timer lelang 15 detik, di-reset tiap ada bid baru
  startTurn();
}
function currentHighest(){
  var hi=0, hiIdx=-1;
  G.bidderOrder.forEach(function(i){
    var b=G.bids[i];
    if(b!==null && b!==undefined && b>hi){ hi=b; hiIdx=i }
  });
  return {bid:hi, idx:hiIdx};
}
function minBid(){
  var hi=currentHighest().bid;
  return hi>0 ? hi+1 : 1;
}
function startTurn(){
  if(G.turnPos>=G.bidderOrder.length){ revealCard(); return; }
  var idx = G.bidderOrder[G.turnPos];
  var pl = G.players[idx];
  if(pl.isBot){
    // giliran bot: langsung ke layar lelang, timer jalan, bot bid sendiri
    renderAuction();
    show("screen-auction"); setPhase("Rebutan");
    startAuctionClock();
    runBotTurn();
    return;
  }
  if(G.mode==="bot"){
    // mode lawan bot manusianya cuma satu, jadi nggak perlu layar oper HP
    renderAuction();
    show("screen-auction"); setPhase("Rebutan");
    startAuctionClock();
    return;
  }
  // layar oper HP: timer lelang berhenti dulu selama HP lagi diserahin, lanjut lagi pas layar bid muncul
  handoffMode = "auction";
  pauseAuctionClock();
  $("handoffAvatar").innerHTML = '<span class="avatar av-'+idx+'" style="margin:0 auto">'+initials(pl.name)+'</span>';
  $("handoffTitle").textContent = "Giliran "+pl.name;
  var c = currentCard();
  var hi = currentHighest();
  var hiTxt = hi.idx>=0 ? "Bid tertinggi sekarang "+hi.bid+" coin, oleh "+escapeHTML(G.players[hi.idx].name)+"." : "Belum ada bid sama sekali.";
  $("handoffText").innerHTML = "Serahkan HP ke <b>"+escapeHTML(pl.name)+"</b>.<br><br>Kartu yang direbutkan: <b>"+escapeHTML(c.n)+"</b> ("+tierLabel(c.t)+").<br>"+hiTxt;
  show("screen-handoff"); setPhase("Gantian HP");
}
function botWillingness(pl, c){
  var tierItems = G.theme.items.filter(function(x){return x.t===c.t});
  var mn=Math.min.apply(null,tierItems.map(function(x){return x.p}));
  var mx=Math.max.apply(null,tierItems.map(function(x){return x.p}));
  var norm = mx>mn ? (c.p-mn)/(mx-mn) : 0.5;
  var base = c.t==="bronze" ? 8+norm*24 : (c.t==="silver" ? 18+norm*34 : 30+norm*58);
  if(c.best) base *= 1.25;
  var slotsLeft = SLOTS - pl.slots.length;
  var reserve = Math.max(0,(slotsLeft-1))*7; // sisain coin buat slot berikutnya
  var cap = Math.max(1, pl.coins - reserve);
  var w = Math.round(base*(0.85+Math.random()*0.35));
  return Math.max(1, Math.min(w, cap));
}
function runBotTurn(){
  var idx = G.bidderOrder[G.turnPos];
  var pl = G.players[idx];
  $("botThinkName").textContent = pl.name+" lagi mikir…";
  botTimerId = setTimeout(function(){
    botTimerId=null;
    var c = currentCard();
    var hi = currentHighest().bid;
    var w = botWillingness(pl, c);
    var val;
    if(pl.coins<=hi || w<=hi){ val = 0; }
    else {
      var inc = 1+Math.floor(Math.random()*6);
      val = Math.min(w, hi+inc, pl.coins);
      if(val<=hi) val = hi+1;
    }
    lockBid(val);
  }, 1000+Math.random()*700);
}
function stopBotTimer(){ if(botTimerId){ clearTimeout(botTimerId); botTimerId=null } }
$("btnHandoffGo").addEventListener("click",function(){
  if(handoffMode==="pick"){
    renderPick();
    show("screen-pick"); setPhase(G.isRepick ? "Pilih lagi" : "Pilih kartu");
    return;
  }
  renderAuction();
  show("screen-auction"); setPhase("Rebutan");
  startAuctionClock();
});
function renderAuction(){
  var c = currentCard();
  var idx = G.bidderOrder[G.turnPos];
  var pl = G.players[idx];
  $("playersStrip").innerHTML = playersHTML(idx);
  var filledSlots = G.players.reduce(function(s,p){return s+p.slots.length},0);
  $("aucProg").textContent = "Ronde "+(G.roundIdx+1)+" dari 4 • "+tierLabel(c.t);
  $("progFill").style.width = (filledSlots/(G.players.length*SLOTS)*100)+"%";
  $("aucCard").innerHTML = cardHTML(c);
  $("aucName").textContent = c.n;
  $("aucSub").textContent = c.s;
  $("aucWhy").textContent = "Ada yang pilih kartu yang sama nih. Rebutan lewat bid!";
  var mb = minBid();
  G.bidValue = pl.coins>=mb ? mb : 0;
  var isBotTurn = !!pl.isBot;
  $("btnViewPool").disabled = isBotTurn;
  $("botThink").classList.toggle("hidden", !isBotTurn);
  $("bidPanel").classList.toggle("hidden", isBotTurn);
  updateBidUI();
  updateHighestBox();
  renderTimer();
  var hi = currentHighest();
  $("minBidNote").textContent = isBotTurn ? "" : (hi.idx>=0 ? "Bid tertinggi: "+hi.bid+" coin. Kamu harus bid minimal "+mb+" coin." : "Belum ada bid. Kamu boleh mulai dari 1 coin.");
  $("turnBanner").innerHTML = '<span class="avatar av-'+idx+'">'+initials(pl.name)+'</span><div><b>'+escapeHTML(pl.name)+', sekarang giliranmu</b><span>Bid lebih tinggi buat dapetin kartunya, atau Pass kalau mundur. Nanti kamu pilih kartu lain.</span></div>';
}
function maxBid(){ var idx=G.bidderOrder[G.turnPos]; return G.players[idx].coins }
function updateBidUI(){
  var idx=G.bidderOrder[G.turnPos]; var pl=G.players[idx];
  var mb = minBid();
  var canBid = pl.coins>=mb;
  if(!canBid) G.bidValue = 0;
  $("bidVal").textContent = G.bidValue;
  var remain = pl.coins - G.bidValue;
  var slotsLeft = SLOTS - pl.slots.length;
  var warn = "";
  if(!canBid) warn = ' <span class="warn">Coinmu tidak cukup untuk bid lebih tinggi. Pilih Pass saja.</span>';
  else if(G.bidValue>0 && remain < (slotsLeft-1)) warn = ' <span class="warn">Hati-hati, sisa coinmu sedikit untuk ronde berikutnya.</span>';
  $("coinInfo").innerHTML = '<span>Coin kamu <b>'+pl.coins+'</b></span><span>Minimal bid <b>'+mb+'</b></span><span>Sisa coin kalau menang <b>'+remain+'</b></span><span>Slot kosong <b>'+slotsLeft+'</b></span>'+(warn?'<span style="flex-basis:100%">'+warn+'</span>':"");
  var adjBtns=document.querySelectorAll("[data-adj]");
  adjBtns.forEach(function(b){
    var d=parseInt(b.getAttribute("data-adj"),10);
    var nv=G.bidValue+d;
    b.disabled = (!canBid || nv<mb || nv>maxBid());
  });
  $("btnLock").disabled = !canBid;
}
document.querySelectorAll("[data-adj]").forEach(function(b){
  b.addEventListener("click",function(){
    var d=parseInt(b.getAttribute("data-adj"),10);
    var nv=G.bidValue+d;
    var mb=minBid();
    if(nv<mb) nv=mb; if(nv>maxBid()) nv=maxBid();
    G.bidValue=nv; updateBidUI();
  });
});
function lockedCount(){
  return G.bidderOrder.filter(function(i){return G.bids[i]!==null}).length;
}
function updateHighestBox(){
  // Bid-nya terbuka: bid tertinggi dan bid terakhir tiap pemain kelihatan semua.
  var hi = currentHighest();
  $("hbNum").textContent = hi.idx>=0 ? hi.bid : "–";
  $("hbLead").textContent = hi.idx>=0 ? G.players[hi.idx].name : "Belum ada bid";
  var turnIdx = G.bidderOrder[G.turnPos];
  var rows="";
  G.players.forEach(function(pl,i){
    var isBidder = G.bidderOrder.indexOf(i)>=0;
    var bidCell, cls="";
    if(!isBidder) bidCell = '<span class="muted">Tidak ikut</span>';
    else if(G.out && G.out[i]) bidCell = G.bids[i]>0 ? '<b>'+G.bids[i]+'</b> <span class="muted">• Pass</span>' : '<span class="muted">Pass</span>';
    else if(i===turnIdx) bidCell = G.bids[i]>0 ? '<b>'+G.bids[i]+'</b> <span style="color:var(--green-dark);font-weight:800">• Gilirannya</span>' : '<span style="color:var(--green-dark);font-weight:800">Gilirannya</span>';
    else if(G.bids[i]===null) bidCell = '<span class="muted">Belum bid</span>';
    else bidCell = '<b>'+G.bids[i]+'</b>';
    if(i===hi.idx) cls="lead";
    else if(i===turnIdx) cls="me";
    rows += '<tr class="'+cls+'"><td>'+escapeHTML(pl.name)+(pl.isBot?'<span class="bot-tag">BOT</span>':'')+'</td><td class="num">'+bidCell+'</td><td class="num">'+pl.coins+'</td></tr>';
  });
  $("bidTableBody").innerHTML = rows;
}
function nextTurnPos(){
  // Cari pemain berikutnya yang masih ikut lelang dan bukan yang lagi mimpin bid.
  // Yang lagi mimpin nggak perlu bid lawan dirinya sendiri. Kalau udah nggak ada yang bisa bales, lelang selesai.
  var n=G.bidderOrder.length;
  var leader=currentHighest().idx;
  for(var k=1;k<=n;k++){
    var pos=(G.turnPos+k)%n;
    var i=G.bidderOrder[pos];
    if(G.out[i]) continue;
    if(i===leader) continue;
    return pos;
  }
  return -1;
}
function lockBid(val){
  pauseAuctionClock(); stopBotTimer();
  var idx=G.bidderOrder[G.turnPos];
  if(val>0){
    G.bids[idx]=val;
    timerLeft = AUCTION_SECONDS*10; // ada bid baru: timer balik lagi ke 15 detik
  } else {
    G.out[idx]=true; // Pass = keluar dari lelang kartu ini, timer nggak di-reset
    if(G.bids[idx]===null) G.bids[idx]=0;
  }
  var np = nextTurnPos();
  if(np<0){ revealCard(); return; }
  G.turnPos = np;
  startTurn();
}
$("btnLock").addEventListener("click",function(){ lockBid(G.bidValue) });
$("btnPass").addEventListener("click",function(){ lockBid(0) });

/* timer lelang: 15 detik, di-reset tiap ada bid baru, kalau habis lelang langsung selesai */
function startAuctionClock(){
  if(timerId) return;
  renderTimer();
  timerId = setInterval(function(){
    timerLeft--;
    renderTimer();
    if(timerLeft<=0){
      // 15 detik nggak ada bid baru: lelang selesai, bid yang belum dikunci nggak dihitung
      stopBotTimer();
      revealCard();
    }
  },100);
}
function renderTimer(){
  var s=Math.max(0,timerLeft/10);
  $("timerNum").textContent = s.toFixed(1)+"s";
  $("timerNum").classList.toggle("low", s<=5);
  var f=$("timerFill");
  f.style.width = Math.max(0,(timerLeft/(AUCTION_SECONDS*10)*100))+"%";
  f.classList.toggle("low", s<=5);
}
function pauseAuctionClock(){ if(timerId){clearInterval(timerId); timerId=null} }
function stopTimer(){ pauseAuctionClock() }

/* ================= REVEAL: pengumuman pemenang rebutan ================= */
function revealCard(){
  stopTimer();
  var c = currentCard();
  // pemenang = bid tertinggi yang lebih dari 0. Kalau seri, yang duluan di urutan bidderOrder menang
  var winIdx=-1, winBid=0;
  G.bidderOrder.forEach(function(i){
    var b=G.bids[i]||0;
    if(b>winBid){ winBid=b; winIdx=i }
  });
  if(winIdx>=0){
    var pl=G.players[winIdx];
    pl.coins -= winBid;
    pl.slots.push(c);
    c.takenBy = winIdx;
    // pemenang udah beres buat ronde ini. Yang kalah tetap di "pending", nanti pilih lagi di tier yang sama
    if(G.inContest) G.pending = G.pending.filter(function(x){return x!==winIdx});
  } else {
    c.takenBy = "dead";
    // nggak ada pemenang: semua yang tadi rebutan tetap pending dan wajib milih kartu lain di tier yang sama
  }
  G.lastReveal = {winIdx:winIdx, winBid:winBid};
  renderReveal();
  show("screen-reveal"); setPhase("Hasil rebutan");
}
function renderReveal(){
  var c=currentCard(); var r=G.lastReveal;
  $("revealTitle").textContent = c.n;
  var strip="";
  if(r.winIdx>=0){
    var pl=G.players[r.winIdx];
    strip = '<div class="big-card-mini">'+cardHTML({n:c.n,s:c.s,p:c.p,t:c.t,takenBy:null})+'</div>'
      + '<div style="flex:1;min-width:0"><div class="kicker">Pemenang rebutan</div>'
      + '<div style="font-family:\'Archivo Black\',sans-serif;font-size:26px;font-weight:800;line-height:1.05">'+escapeHTML(pl.name)+'</div>'
      + '<div class="muted" style="font-size:13.5px;font-weight:600;line-height:1.5">Sekarang '+escapeHTML(pl.name)+' punya '+pl.slots.length+' dari '+SLOTS+' kartu.</div></div>'
      + '<div style="text-align:right"><div class="hb-label">Harga akhir</div><div class="sold-for">'+r.winBid+' <small style="font-size:13px;color:var(--muted)">COIN</small></div></div>';
  } else {
    strip = '<div style="flex:1"><div class="kicker" style="color:var(--muted)">Tidak ada pemenang</div>'
      + '<div style="font-family:\'Archivo Black\',sans-serif;font-size:24px;font-weight:800;line-height:1.15">Semua memilih Pass</div>'
      + '<div class="muted" style="font-size:13.5px;font-weight:600;line-height:1.5;margin-top:4px">Kartu ini tidak dipakai. Yang ikut rebutan tadi akan memilih kartu lain.</div></div>';
  }
  $("revealStrip").innerHTML = strip;
  var rows="";
  var sorted = G.players.map(function(pl,i){return i}).sort(function(a,b){return (G.bids[b]||0)-(G.bids[a]||0)});
  sorted.forEach(function(i){
    var pl=G.players[i]; var b=G.bids[i];
    var bidTxt;
    if(G.bidderOrder.indexOf(i)<0) bidTxt = '<span class="muted">Tidak ikut</span>';
    else if(b===null) bidTxt = '<span class="muted">Waktu habis</span>';
    else if(b===0) bidTxt = '<span class="muted">Pass</span>';
    else bidTxt = b;
    rows += '<tr class="'+(i===r.winIdx?'lead':'')+'"><td>'+escapeHTML(pl.name)+(pl.isBot?'<span class="bot-tag">BOT</span>':'')+(i===r.winIdx?' • Pemenang':'')+'</td><td class="num">'+bidTxt+'</td><td class="num">'+pl.coins+'</td></tr>';
  });
  $("revealTableBody").innerHTML = rows;
  $("revealPlayers").innerHTML = playersHTML(-1);
  if(G.inContest){
    var moreContests = (G.contestIdx+1) < (G.contestQueue ? G.contestQueue.length : 0);
    if(moreContests) $("btnNextCard").textContent = "Rebutan berikutnya";
    else if(G.pending.length>0) $("btnNextCard").textContent = "Yang kalah pilih lagi";
    else if(G.roundIdx+1>=G.rounds.length) $("btnNextCard").textContent = "Lihat hasil";
    else $("btnNextCard").textContent = "Lanjut ke ronde "+tierLabel(G.rounds[G.roundIdx+1]);
  } else {
    $("btnNextCard").textContent = "Lanjut";
  }
}
$("btnNextCard").addEventListener("click",function(){
  if(G.inContest){
    G.contestIdx++;
    startNextContest();
    return;
  }
  nextPickRound();
});

/* ================= RESULT: hasil akhir & peringkat ================= */
function showResult(){
  stopTimer();
  var ranked = G.players.map(function(pl,i){return {pl:pl,i:i,tp:totalPower(pl)}})
    .sort(function(a,b){ if(b.tp!==a.tp) return b.tp-a.tp; return b.pl.coins-a.pl.coins });
  var champ = ranked[0];
  $("champName").textContent = champ.pl.name;
  $("champPower").textContent = champ.tp;
  var html="";
  ranked.forEach(function(r,rank){
    var cards = r.pl.slots.map(function(c){return cardHTML(c)}).join("");
    var emptyNote = r.pl.slots.length<SLOTS ? '<p class="muted" style="margin:8px 0 0;font-size:13px;font-weight:600">'+r.pl.slots.length+' dari '+SLOTS+'</p>' : "";
    html += '<div class="panel rank-row'+(rank===0?' first':'')+'"><div class="rank-num">'+(rank+1)+'</div>'
      + '<div style="flex:1;min-width:0"><div class="p-head" style="display:flex;align-items:center;gap:8px"><span class="avatar av-'+r.i+'" style="width:36px;height:36px;flex-basis:36px;font-size:15px">'+initials(r.pl.name)+'</span>'
      + '<span style="font-weight:800;font-size:17px">'+escapeHTML(r.pl.name)+(r.pl.isBot?'<span class="bot-tag">BOT</span>':'')+'</span>'
      + '<span style="margin-left:auto;text-align:right"><span style="display:block;font-family:\'Archivo Black\',sans-serif;font-weight:800;font-size:22px;color:var(--green-deep);line-height:1">'+r.tp+'</span><span style="font-size:10.5px;color:var(--muted);font-weight:700;letter-spacing:.08em">KEKUATAN • SISA '+r.pl.coins+' COIN</span></span></div>'
      + '<div class="team-cards">'+cards+'</div>'+emptyNote+'</div></div>';
  });
  $("rankList").innerHTML = html;
  show("screen-result"); setPhase("Hasil akhir");
}
$("btnRematch").addEventListener("click",function(){
  var next; do{ next=Math.floor(Math.random()*THEMES.length) }while(THEMES[next].id===G.theme.id && THEMES.length>1);
  setupThemeIdx=next;
  // pemain (termasuk bot) dan mode-nya tetap sama
  var theme=THEMES[setupThemeIdx];
  var mode=G.mode;
  var players=G.players.map(function(p){return {name:p.name, coins:START_COINS, slots:[], isBot:!!p.isBot}});
  var pool=buildPool(theme, players.length);
  G={theme:theme,players:players,pool:pool,cardIdx:0,bids:[],bidderOrder:[],turnPos:0,bidValue:1,auctionNo:0,mode:mode,rounds:PICK_ROUNDS.slice(),roundIdx:0,pending:[],picks:{},pickQueue:[],pickPos:0,contestQueue:[],contestIdx:0,inContest:false,isRepick:false,lastPickFree:[],lastPickContested:[]};
  startPickRound(false);
});
$("btnToSetup").addEventListener("click",function(){
  stopTimer(); renderSetupTheme(); renderNameInputs(); show("screen-setup"); setPhase("Mulai");
});

/* init: jalanin tampilan awal pas halaman dibuka */
renderSetupTheme();
renderNameInputs();
