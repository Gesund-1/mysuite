const $=s=>document.querySelector(s), money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);
const TYPES={income:'Pemasukan',expense:'Pengeluaran',debt:'Utang bertambah',debt_payment:'Pembayaran utang',saving_deposit:'Setoran tabungan',saving_withdrawal:'Penarikan tabungan'};
async function api(url,opt={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opt});const d=await r.json();if(!r.ok||d.ok===false)throw Error(d.error||'Permintaan gagal');return d}
function toast(t,error=false){const e=$('#toast');e.textContent=t;e.className='show'+(error?' error':'');clearTimeout(toast.timer);toast.timer=setTimeout(()=>e.className='',2800)}
function safe(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function date(s){return s?new Date(s.replace(' ','T')).toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'-'}
function toLocalInput(s){const d=new Date(s.replace(' ','T'));const pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`}
function status(p){return p>=80?'danger':p>=65?'warning':'safe'}
function statusText(p){return p>=80?'Kritis · sisa 20% atau kurang':p>=65?'Hampir habis':'Aman'}
function page(p){document.querySelectorAll('.page').forEach(x=>x.classList.add('hide'));const target=$('#'+p);if(!target)return;target.classList.remove('hide');document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===p));$('#title').textContent=({dashboard:'Dash',chat:'Chat',catat:'Catat',tabel:'Tabel',analytics:'Analitik',budget:'Budget',logs:'Log',tools:'Tools'})[p]||p;$('#subtitle').textContent=({dashboard:'Ringkasan kondisi keuangan',chat:'Catat transaksi dengan format prefix',catat:'Input transaksi manual',tabel:'Riwayat dan pengelolaan transaksi',analytics:'Grafik perkembangan keuangan',budget:'Batas pengeluaran harian, mingguan, dan bulanan',logs:'Terminal riwayat aktivitas',tools:'Kurs dan harga pasar'})[p]||'';if(p==='tabel')loadTransactions();if(p==='analytics')loadAnalytics().catch(e=>toast('Gagal memuat analitik: '+e.message,true));if(p==='budget')loadBudgets().catch(e=>toast('Gagal memuat budget: '+e.message,true));if(p==='logs')loadLogs();if(p==='tools')showTool('calculator');$('.sidebar').classList.remove('open')}
document.querySelectorAll('.nav').forEach(x=>x.onclick=()=>page(x.dataset.page));document.querySelectorAll('[data-go]').forEach(x=>x.onclick=()=>page(x.dataset.go));$('#menu').onclick=()=>$('.sidebar').classList.toggle('open');
function progressHTML(label,used,limit){const p=limit?Math.round(used/limit*100):0,cl=status(p);return `<div class="budgetline ${cl}"><div class="between"><b>${safe(label)}</b><span class="statuspill ${cl}">${limit?statusText(p):'Belum diatur'}</span></div><div class="between budgetnumbers"><small>${money(used)} / ${limit?money(limit):'—'}</small><b>${limit?p+'%':'—'}</b></div><div class="track"><i class="${cl}" style="width:${Math.min(100,p)}%"></i></div><small class="budgetremain">${limit?'Sisa '+money(Math.max(0,limit-used)):'Tetapkan batas untuk memantau'}</small></div>`}
async function loadDashboard(){const s=await api('/api/summary');const d=s.data;$('#balance').textContent=money(d.balance);$('#income').textContent=money(d.income);$('#expense').textContent=money(d.expense);$('#debt').textContent=money(d.debt);$('#saving').textContent=money(d.savings)}
function accountOf(type){return type==='income'||type==='expense'?'cash':type==='saving_deposit'||type==='saving_withdrawal'?'vault':'debt'}
function signOf(type){return ['income','saving_deposit','debt'].includes(type)?'+':'-'}
function typeOf(account,sign){return account==='cash'?(sign==='+'?'income':'expense'):account==='vault'?(sign==='+'?'saving_deposit':'saving_withdrawal'):(sign==='+'?'debt':'debt_payment')}
function directionClass(account,sign){return account==='debt'?(sign==='+'?'dir-debt-plus':'dir-debt-minus'):(sign==='+'?'dir-plus':'dir-minus')}
function render(rows,target,actions){target.innerHTML=rows.length?rows.map(r=>{const account=accountOf(r.type),sign=signOf(r.type),label=account==='debt'?'Debt':account==='vault'?'Vault':'Cash';return `<tr><td class="idcell">#${r.id}</td><td><span class="typepill ${account}">${label}</span></td><td><b class="direction ${directionClass(account,sign)}">${sign}</b></td><td>${date(r.created_at)}</td><td class="right">${money(r.amount)}</td><td class="desc-cell"><b>${safe(r.description)}</b><small>${safe(r.category)}</small></td>${actions?`<td class="right actions"><button class="editbtn" data-edit="${r.id}">Edit</button><button class="deletebtn" data-del="${r.id}">Hapus</button></td>`:''}</tr>`}).join(''):'<tr><td colspan="7" class="emptycell">Belum ada transaksi.</td></tr>'}
async function loadTransactions(){const q=encodeURIComponent($('#search').value||''),type=$('#filter').value,d=await api('/api/transactions?limit=500&q='+q+'&type='+type);render(d.data,$('#rows'),true);$('#rowcount').textContent=`${d.data.length} transaksi ditampilkan`}
$('#search').oninput=()=>loadTransactions().catch(e=>toast(e.message,true));$('#filter').onchange=()=>loadTransactions().catch(e=>toast(e.message,true));
$('#rows').onclick=async e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-del]');if(edit){const id=Number(edit.dataset.edit),r=(await api('/api/transactions?limit=500')).data.find(x=>x.id===id);if(!r)return toast('Transaksi tidak ditemukan.',true);$('#editid').value=id;$('#editsign').value=signOf(r.type);$('#editaccount').value=accountOf(r.type);$('#editdesc').value=r.description;$('#editamount').value=r.amount;$('#editdate').value=toLocalInput(r.created_at);$('#editmodal').classList.remove('hide');return}if(del){const id=del.dataset.del;if(!confirm(`Hapus transaksi #${id}?`))return;try{await api('/api/transactions/'+id,{method:'DELETE'});toast('Transaksi dihapus');await loadTransactions();await loadDashboard();if(!$('#analytics').classList.contains('hide'))await loadAnalytics();if(!$('#logs').classList.contains('hide'))await loadLogs();}catch(x){toast(x.message,true)}}};
$('#editform').onsubmit=async e=>{e.preventDefault();const id=$('#editid').value;try{await api('/api/transactions/'+id,{method:'PUT',body:JSON.stringify({sign:$('#editsign').value,account:$('#editaccount').value,description:$('#editdesc').value,amount:Number($('#editamount').value),created_at:$('#editdate').value})});$('#editmodal').classList.add('hide');toast('Perubahan transaksi disimpan');await loadTransactions();await loadDashboard();if(!$('#budget').classList.contains('hide'))await loadBudgets();if(!$('#analytics').classList.contains('hide'))await loadAnalytics();if(!$('#logs').classList.contains('hide'))await loadLogs()}catch(x){toast(x.message,true)}};$('#canceledit').onclick=()=>$('#editmodal').classList.add('hide');$('#canceledit2').onclick=()=>$('#editmodal').classList.add('hide');
function msg(text,who){const d=document.createElement('div');d.className='bubble '+who;d.textContent=text;$('#messages').append(d);$('#messages').scrollTop=$('#messages').scrollHeight}
// Chat sengaja kosong saat pertama dibuka; pesan hanya muncul setelah pengguna mengirim input.
$('#chatform').onsubmit=async e=>{e.preventDefault();const inp=$('#message'),v=inp.value.trim();if(!v)return;msg(v,'user');inp.value='';try{const d=await api('/api/chat',{method:'POST',body:JSON.stringify({message:v})}),t=d.transaction;msg(`${TYPES[t.type]} berhasil dicatat · #${t.id} · ${money(t.amount)} · ${t.description}`,'bot');await loadDashboard();if(!$('#analytics').classList.contains('hide'))await loadAnalytics();if(!$('#logs').classList.contains('hide'))await loadLogs()}catch(x){msg(x.message+' Tidak ada perubahan data.','bot')}};
// Input manual memakai endpoint terpisah dari parser Chat agar formatnya tidak saling bentrok.
function localDateTimeValue(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`}
$('#manualdate').value=localDateTimeValue();
$('#manualform').onsubmit=async e=>{e.preventDefault();const f=e.target,payload={created_at:f.elements.created_at.value,sign:f.elements.sign.value,account:f.elements.account.value,amount:Number(f.elements.amount.value),description:f.elements.description.value.trim()};try{const result=await api('/api/transactions/manual',{method:'POST',body:JSON.stringify(payload)});toast('Transaksi manual berhasil disimpan');f.reset();$('#manualdate').value=localDateTimeValue();await loadTransactions();await loadDashboard();if(!$('#analytics').classList.contains('hide'))await loadAnalytics();if(!$('#budget').classList.contains('hide'))await loadBudgets();if(!$('#logs').classList.contains('hide'))await loadLogs()}catch(err){toast(err.message,true)}};
async function loadLogs(){const d=await api('/api/logs?limit=500'),el=$('#loglist');el.innerHTML=`<div class="terminalbar"><span></span><span></span><span></span><b>finance-manager :: activity.log</b></div><div class="terminalbody"><div class="terminal-line terminal-muted">[SYSTEM] ${safe(new Date().toLocaleString('id-ID'))} · log stream initialized</div>`+(d.data.length?d.data.map(x=>`<div class="terminal-entry"><span class="terminal-time">[${safe(x.created_at)}]</span><span class="terminal-tag ${safe(x.action.toLowerCase())}">${safe(x.action.toUpperCase())}</span><span class="terminal-source">${safe(x.source)}</span><span class="terminal-message">${safe(x.description)}</span><span class="terminal-id">L${x.id}${x.transaction_id?' · T'+x.transaction_id:''}</span></div>`).join(''):'<div class="terminal-line terminal-muted">[INFO] Belum ada aktivitas tersimpan.</div>')+`<div class="terminal-line terminal-cursor">_</div></div>`}
$('#refreshlogs').onclick=()=>loadLogs().catch(e=>toast(e.message,true));

async function loadBudgets(){
  const d=await api('/api/budgets');
  const form=$('#budgetform');
  for(const key of ['daily','weekly','monthly']){
    form.elements[key].value=d.data[key]||0;
  }
  const labels={daily:'Anggaran harian',weekly:'Anggaran mingguan',monthly:'Anggaran bulanan'};
  $('#budgetdetails').innerHTML=['daily','weekly','monthly']
    .map(key=>progressHTML(labels[key],d.spent[key],d.data[key]))
    .join('');
}
$('#budgetform').onsubmit=async event=>{
  event.preventDefault();
  const form=event.target;
  const payload={
    daily:Number(form.elements.daily.value),
    weekly:Number(form.elements.weekly.value),
    monthly:Number(form.elements.monthly.value)
  };
  try{
    await api('/api/budgets',{method:'PUT',body:JSON.stringify(payload)});
    toast('Budget harian, mingguan, dan bulanan disimpan');
    await loadBudgets();
    await loadDashboard();
  }catch(error){toast(error.message,true)}
};

// Mesin kalkulator lama dihapus agar tidak ada dua implementasi yang saling tumpang tindih.

// Grafik SVG dibuat dari data API; tidak membutuhkan library eksternal.
const CHART_COLORS={a:'#20a879',b:'#e05268'};
function compactMoney(v){const n=Number(v)||0;if(n>=1e9)return (n/1e9).toLocaleString('id-ID',{maximumFractionDigits:1})+'M';if(n>=1e6)return (n/1e6).toLocaleString('id-ID',{maximumFractionDigits:1})+'jt';if(n>=1e3)return (n/1e3).toLocaleString('id-ID',{maximumFractionDigits:0})+'k';return String(n)}
function renderLineChart(target,labels,first,second,firstName,secondName){
  const width=720,height=270,left=58,right=18,top=18,bottom=48,plotW=width-left-right,plotH=height-top-bottom;
  const values=[...first,...second].map(v=>Number(v)||0),max=Math.max(1,...values),niceMax=Math.ceil(max/(Math.pow(10,Math.floor(Math.log10(max)))*0.25))*(Math.pow(10,Math.floor(Math.log10(max)))*0.25);
  const x=i=>left+(labels.length<=1?plotW/2:i*plotW/(labels.length-1)),y=v=>top+plotH-(Math.max(0,Number(v)||0)/niceMax)*plotH;
  const path=arr=>arr.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
  const ticks=4;let grid='';for(let i=0;i<=ticks;i++){const val=niceMax*i/ticks,yy=y(val);grid+=`<line x1="${left}" y1="${yy}" x2="${width-right}" y2="${yy}" stroke="#e9edf2" stroke-dasharray="3 4"/><text x="${left-9}" y="${yy+4}" text-anchor="end" fill="#8793a2" font-size="11">${compactMoney(val)}</text>`}
  const step=Math.max(1,Math.ceil(labels.length/7));let xlabels='';labels.forEach((label,i)=>{if(i%step===0||i===labels.length-1)xlabels+=`<text x="${x(i)}" y="${height-18}" text-anchor="middle" fill="#8793a2" font-size="10">${safe(label)}</text>`});
  const dots=(arr,color)=>arr.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="3.8" fill="${color}" stroke="white" stroke-width="2"><title>${safe(labels[i])}: ${money(v)}</title></circle>`).join('');
  target.innerHTML=`<svg class="analytics-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik garis ${safe(firstName)} dan ${safe(secondName)}"><g>${grid}</g><path d="${path(first)}" fill="none" stroke="${CHART_COLORS.a}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="${path(second)}" fill="none" stroke="${CHART_COLORS.b}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots(first,CHART_COLORS.a)}${dots(second,CHART_COLORS.b)}${xlabels}</svg>`;
}
async function loadAnalytics(){const period=$('#analyticsperiod').value;const d=await api('/api/analytics?period='+encodeURIComponent(period));const a=d.data;renderLineChart($('#cashchart'),a.labels,a.income,a.expense,'Pemasukan','Pengeluaran');renderLineChart($('#savingchart'),a.labels,a.saving_deposit,a.saving_withdrawal,'Setoran','Penarikan');renderLineChart($('#debtchart'),a.labels,a.debt,a.debt_payment,'Utang baru','Pembayaran');}
$('#analyticsperiod').onchange=()=>loadAnalytics().catch(e=>toast('Gagal memuat analitik: '+e.message,true));
$('#helpbtn').onclick=()=>$('#helpmodal').classList.remove('hide');$('#closehelp').onclick=()=>$('#helpmodal').classList.add('hide');$('#helpmodal').onclick=e=>{if(e.target.id==='helpmodal')e.currentTarget.classList.add('hide')};

// ===== TOOLS: kurs, logam mulia, dan harga bahan pokok =====
const FX_BASE='https://api.frankfurter.dev/v1';
const METAL_BASE='https://api.gold-api.com';
const FOOD_BASE='https://harga-pangan.fly.dev';
const METALS=[['XAU','Emas'],['XAG','Perak'],['XPT','Platinum'],['XPD','Palladium']];
const numberID=n=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:4}).format(Number(n)||0);
// Menerima format Indonesia: 3.481,80 atau 3481,80; titik adalah pemisah ribuan.
function parseIDNumber(value){
  if(typeof value!=='string')value=String(value??'');
  const raw=value.trim().replace(/\s/g,'');
  if(!raw||!/^\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^\d+(?:,\d+)?$/.test(raw))return NaN;
  const normalized=raw.replace(/\./g,'').replace(',','.');
  const result=Number(normalized);return Number.isFinite(result)?result:NaN;
}
const currencyFmt=(n,c)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:c,maximumFractionDigits:2}).format(Number(n)||0);
async function getJSON(url){const r=await fetch(url,{headers:{Accept:'application/json'}});if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json()}
function setMarketError(id,msg){const el=$(id);if(el)el.textContent=msg}
async function loadCurrencies(){
  const data=await getJSON(FX_BASE+'/currencies');
  const entries=Object.entries(data).sort((a,b)=>a[0].localeCompare(b[0]));
  const fill=(el,selected)=>{el.innerHTML=entries.map(([code,name])=>`<option value="${safe(code)}" ${code===selected?'selected':''}>${safe(code)} — ${safe(name)}</option>`).join('')};
  fill($('#fxfrom'),'USD');fill($('#fxto'),'IDR');
  $('#fxresult').textContent='Pilih mata uang dan nominal, lalu tekan Konversi.';
}
async function convertCurrency(event){
  event.preventDefault();
  const amount=parseIDNumber($('#fxamount').value),from=$('#fxfrom').value,to=$('#fxto').value;
  if(!Number.isFinite(amount)||amount<=0){toast('Nominal tidak valid. Contoh format: 3.481,80',true);return}
  const out=$('#fxresult');out.textContent='Mengambil kurs terbaru...';
  try{
    if(from===to){out.innerHTML=`<strong>${numberID(amount)} ${safe(from)} = ${numberID(amount)} ${safe(to)}</strong><small>Kedua mata uang sama.</small>`;return}
    const d=await getJSON(`${FX_BASE}/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`);
    const rate=Number(d.rates?.[to]);
    if(!Number.isFinite(rate))throw Error('Pasangan mata uang tidak tersedia dari sumber.');
    out.innerHTML=`<strong>${safe(currencyFmt(amount*rate,to))}</strong><small>${numberID(amount)} ${safe(from)} × ${numberID(rate)} ${safe(to)} per 1 ${safe(from)}</small><small>Tanggal kurs: ${safe(d.date||'Tidak tersedia')}</small>`;
  }catch(e){out.textContent='Gagal mengambil kurs: '+e.message}
}
function metalPriceValue(d){for(const k of ['price','ask','value','last']){const n=Number(d?.[k]);if(Number.isFinite(n)&&n>0)return n}return null}
async function loadMetals(){
  const grid=$('#metalsgrid');grid.innerHTML='<p class="muted">Mengambil harga logam...</p>';
  try{
    const results=await Promise.all(METALS.map(async([symbol,name])=>{
      const d=await getJSON(`${METAL_BASE}/price/${symbol}`);
      return {symbol,name,price:metalPriceValue(d),updated:d.updatedAt||d.updated_at||d.timestamp||d.date||null};
    }));
    let usdIdr=null,fxDate='';
    try{const fx=await getJSON(FX_BASE+'/latest?base=USD&symbols=IDR');usdIdr=Number(fx.rates?.IDR);fxDate=fx.date||''}catch{}
    grid.innerHTML=results.map(x=>{
      if(!x.price)return `<div class="metal-card"><small>${safe(x.name)}</small><b>Data tidak tersedia</b><span>${safe(x.symbol)}</span></div>`;
      const perGram=usdIdr?x.price*usdIdr/31.1034768:null;
      return `<div class="metal-card"><small>${safe(x.name)} · ${safe(x.symbol)}</small><b>${currencyFmt(x.price,'USD')} / oz t</b><span>${perGram?currencyFmt(perGram,'IDR')+' / gram':'Konversi IDR belum tersedia'}</span><small class="market-source">${x.updated?'Update: '+safe(x.updated):'Waktu update tidak disediakan API'}</small></div>`;
    }).join('');
    $('#metalsupdated').textContent='Sumber: Gold API · spot USD per troy ounce (31,1035 gram). Estimasi IDR/gram memakai kurs referensi Frankfurter'+(fxDate?' tanggal '+fxDate:'')+'.';
  }catch(e){grid.innerHTML=`<p class="market-error">Gagal memuat harga logam: ${safe(e.message)}. Coba perbarui beberapa saat lagi.</p>`}
}
function formatFoodPrice(n){return Number.isFinite(Number(n))?currencyFmt(Number(n),'IDR'):'—'}
async function loadFood(){
  const province=$('#foodprovince').value.trim();if(!province){toast('Nama provinsi wajib diisi.',true);return}
  const rows=$('#foodrows');rows.innerHTML='<tr><td colspan="4" class="emptycell">Mengambil data harga pangan...</td></tr>';
  $('#foodstatus').textContent='Menghubungi sumber data PIHPS...';
  try{
    const d=await getJSON(`${FOOD_BASE}/harga/terbaru?provinsi=${encodeURIComponent(province)}`);
    const groups=Array.isArray(d.data)?d.data:[];
    const flat=[];
    groups.forEach(g=>(Array.isArray(g.harga)?g.harga:[]).forEach(h=>{
      const w=h.wilayah||{};
      if(!w.nama)return;
      flat.push({commodity:g.komoditas?.nama||'Komoditas',region:w.nama,price:h.harga,unit:g.komoditas?.satuan||'—'});
    }));
    flat.sort((a,b)=>a.commodity.localeCompare(b.commodity,'id')||a.region.localeCompare(b.region,'id'));
    rows.innerHTML=flat.length?flat.map(x=>`<tr><td>${safe(x.commodity)}</td><td>${safe(x.region)}</td><td class="food-price">${formatFoodPrice(x.price)}</td><td>${safe(x.unit)}</td></tr>`).join(''):'<tr><td colspan="4" class="emptycell">Tidak ada data untuk wilayah tersebut.</td></tr>';
    $('#foodstatus').textContent=`${flat.length} data harga · Wilayah: ${province} · Tanggal data: ${d.tanggal||d.tanggal_update||'tidak disediakan API'}`;
  }catch(e){
    rows.innerHTML=`<tr><td colspan="4" class="emptycell">Gagal mengambil data: ${safe(e.message)}</td></tr>`;
    $('#foodstatus').textContent='Sumber API tidak dapat dihubungi. Coba lagi nanti atau periksa nama provinsi.';
  }
}
const toolLoaded={calculator:true,currency:false,metals:false,food:false};
function showTool(name){
  document.querySelectorAll('.tool-panel').forEach(el=>el.classList.toggle('hide',el.id!=='tool-'+name));
  document.querySelectorAll('.tool-tab').forEach(el=>{const active=el.dataset.tool===name;el.classList.toggle('active',active);el.setAttribute('aria-selected',String(active))});
  if(toolLoaded[name])return;
  toolLoaded[name]=true;
  if(name==='currency')loadCurrencies().catch(e=>setMarketError('#fxresult','Gagal memuat mata uang: '+e.message));
  if(name==='metals')loadMetals();
  if(name==='food')loadFood();
}
document.querySelectorAll('.tool-tab').forEach(btn=>btn.addEventListener('click',()=>showTool(btn.dataset.tool)));
$('#fxform').onsubmit=convertCurrency;
$('#refreshmetals').onclick=()=>loadMetals();
$('#foodform').onsubmit=e=>{e.preventDefault();loadFood()};
$('#refreshfood').onclick=()=>loadFood();

// Kalkulator dasar: state machine tunggal, urutan operasi seperti kalkulator umum.
// Nilai internal selalu Number; tampilan menggunakan format Indonesia.
const calcDisplay=$('#calcdisplay');
let calcEntry='0';
let calcAccumulator=null;
let calcPendingOperator=null;
let calcWaitingForOperand=false;
let calcLastOperator=null;
let calcLastOperand=null;
let calcHasError=false;
function calcReadEntry(){
  const raw=String(calcEntry).trim().replace(/\s/g,'');
  if(!raw || raw===',') return 0;
  if(!/^\d*(?:,\d*)?$/.test(raw)) return NaN;
  return Number(raw.replace(',','.'));
}
function calcFormat(value){
  if(!Number.isFinite(value)) return 'Error';
  const rounded=Math.round((value+Number.EPSILON)*1e10)/1e10;
  return new Intl.NumberFormat('id-ID',{maximumFractionDigits:10}).format(rounded);
}
function calcRender(){calcDisplay.value=calcHasError?'Tidak bisa dihitung':calcFormat(calcReadEntry());}
function calcReset(){
  calcEntry='0';calcAccumulator=null;calcPendingOperator=null;
  calcWaitingForOperand=false;calcLastOperator=null;calcLastOperand=null;
  calcHasError=false;calcDisplay.value='';
}
function calcCompute(a,b,op){
  if(op==='+')return a+b;
  if(op==='-')return a-b;
  if(op==='*')return a*b;
  if(op==='/')return b===0?NaN:a/b;
  return b;
}
function calcSetError(){calcHasError=true;calcEntry='0';calcAccumulator=null;calcPendingOperator=null;calcWaitingForOperand=true;calcDisplay.value='Tidak bisa dibagi 0';}
function calcInputDigit(digit){
  if(calcHasError)calcReset();
  if(calcWaitingForOperand){calcEntry=digit;calcWaitingForOperand=false;}
  else if(calcEntry.replace(',','').length<15){calcEntry=calcEntry==='0'?digit:calcEntry+digit;}
  calcLastOperator=null;calcLastOperand=null;calcRender();
}
function calcInputDecimal(){
  if(calcHasError)calcReset();
  if(calcWaitingForOperand){calcEntry='0,';calcWaitingForOperand=false;}
  else if(!calcEntry.includes(','))calcEntry+=',';
  calcLastOperator=null;calcLastOperand=null;calcRender();
}
function calcChooseOperator(op){
  if(calcHasError)return;
  const current=calcReadEntry();if(!Number.isFinite(current))return;
  if(calcPendingOperator && !calcWaitingForOperand){
    const result=calcCompute(calcAccumulator,current,calcPendingOperator);
    if(!Number.isFinite(result)){calcSetError();return;}
    calcAccumulator=result;calcEntry=String(result).replace('.',',');
  }else if(calcAccumulator===null || !calcPendingOperator){
    calcAccumulator=current;
  }
  calcPendingOperator=op;calcWaitingForOperand=true;
  calcLastOperator=null;calcLastOperand=null;calcDisplay.value=calcFormat(calcAccumulator);
}
function calcEquals(){
  if(calcHasError)return;
  if(calcPendingOperator){
    const right=calcWaitingForOperand?calcAccumulator:calcReadEntry();
    const left=calcAccumulator;
    const op=calcPendingOperator;
    const result=calcCompute(left,right,op);
    if(!Number.isFinite(result)){calcSetError();return;}
    calcEntry=String(Math.round((result+Number.EPSILON)*1e10)/1e10).replace('.',',');
    calcAccumulator=null;calcPendingOperator=null;calcWaitingForOperand=true;
    calcLastOperator=op;calcLastOperand=right;calcRender();return;
  }
  if(calcLastOperator && calcLastOperand!==null){
    const result=calcCompute(calcReadEntry(),calcLastOperand,calcLastOperator);
    if(!Number.isFinite(result)){calcSetError();return;}
    calcEntry=String(Math.round((result+Number.EPSILON)*1e10)/1e10).replace('.',',');
    calcWaitingForOperand=true;calcRender();
  }
}
function calcBackspace(){
  if(calcHasError){calcReset();return;}
  if(calcWaitingForOperand){calcEntry='0';calcWaitingForOperand=false;}
  else {calcEntry=calcEntry.length>1?calcEntry.slice(0,-1):'0';if(calcEntry==='-'||calcEntry==='')calcEntry='0';}
  calcLastOperator=null;calcLastOperand=null;calcRender();
}
document.querySelector('.keypad').addEventListener('click',e=>{
  const btn=e.target.closest('[data-calc]');if(!btn)return;
  const key=btn.dataset.calc;
  if(key==='clear'){calcReset();return;}
  if(key==='back'){calcBackspace();return;}
  if(key==='='){calcEquals();return;}
  if(['+','-','*','/'].includes(key)){calcChooseOperator(key);return;}
  if(key===','){calcInputDecimal();return;}
  if(/^\d$/.test(key))calcInputDigit(key);
});
// Keyboard fisik juga mengikuti tombol kalkulator.
calcDisplay.addEventListener('keydown',e=>{
  if(/^\d$/.test(e.key)){e.preventDefault();calcInputDigit(e.key);}
  else if(e.key===','||e.key==='.'){e.preventDefault();calcInputDecimal();}
  else if(['+','-','*','/'].includes(e.key)){e.preventDefault();calcChooseOperator(e.key);}
  else if(e.key==='Enter'||e.key==='='){e.preventDefault();calcEquals();}
  else if(e.key==='Backspace'){e.preventDefault();calcBackspace();}
  else if(e.key==='Escape'){e.preventDefault();calcReset();}
});
// Pengguna tetap boleh mengetik angka langsung di layar dengan koma desimal.
calcDisplay.addEventListener('input',()=>{
  const cleaned=calcDisplay.value.replace(/[^0-9,]/g,'');
  const comma=cleaned.indexOf(',');
  calcEntry=comma<0?cleaned:(cleaned.slice(0,comma+1)+cleaned.slice(comma+1).replace(/,/g,''));
  if(!calcEntry)calcEntry='0';
  calcAccumulator=null;calcPendingOperator=null;calcWaitingForOperand=false;
  calcLastOperator=null;calcLastOperand=null;calcHasError=false;
});
// Tema tersimpan lokal. Ikon dibuat dengan SVG, bukan emoji.
function applyTheme(theme){document.documentElement.dataset.theme=theme;const dark=theme==='dark';$('#themeIcon').innerHTML=dark?'<path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.6 8.6 0 1 0 20.5 15.2Z"/>':'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>';$('#themeToggle').setAttribute('aria-label',dark?'Ganti ke tema terang':'Ganti ke tema gelap');const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#101820':'#f5f7fa'}
let savedTheme='light';try{savedTheme=localStorage.getItem('finance-theme')||'light'}catch{}applyTheme(savedTheme);
$('#themeToggle').onclick=()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme(next);try{localStorage.setItem('finance-theme',next)}catch{}};
$('#date').textContent=new Date().toLocaleDateString('id-ID',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});loadDashboard().catch(e=>toast('Gagal memuat: '+e.message,true));


async function exportFinanceCSV(){try{const d=await api('/api/transactions?limit=1000');const rows=[['ID','Tanggal','Jenis','Nominal','Keterangan','Kategori'],...d.data.map(r=>[r.id,r.created_at,r.type,r.amount,r.description,r.category])];const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='keuangan-mysuite.csv';a.click();URL.revokeObjectURL(a.href)}catch(e){toast('Gagal mengekspor: '+e.message,true)}}

// XLS kompatibel Excel: SpreadsheetML 2003, tanpa library eksternal.
function xmlEscape(value){
  return String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function xlsCell(value, type){
  const t=type || (typeof value === 'number' ? 'Number' : 'String');
  return `<Cell><Data ss:Type="${t}">${xmlEscape(value)}</Data></Cell>`;
}
async function exportFinanceXLS(){
  try{
    const [transactions,budgets]=await Promise.all([
      api('/api/transactions?limit=100000'),api('/api/budgets')
    ]);
    const rows=transactions.data || [];
    const txHeader=['ID','Jenis','Arah','Tanggal','Nominal','Keterangan','Kategori'];
    const txRows=[txHeader,...rows.map(r=>[Number(r.id),accountOf(r.type),signOf(r.type),r.created_at,Number(r.amount),r.description,r.category])];
    const budgetRows=[['Periode','Anggaran'],...['daily','weekly','monthly'].map(k=>[k,Number(budgets.data?.[k]||0)])];
    const sheet=(name,data)=>`<Worksheet ss:Name="${name}"><Table>${data.map(row=>`<Row>${row.map((v,i)=>xlsCell(v,(i===0&&typeof v==='number')||typeof v==='number'?'Number':'String')).join('')}</Row>`).join('')}</Table></Worksheet>`;
    const xml=`<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 ${sheet('Transaksi',txRows)}
 ${sheet('Budget',budgetRows)}
</Workbook>`;
    const blob=new Blob(['\ufeff',xml],{type:'application/xml;charset=utf-8'});
    if(window.MySuiteNative && typeof MySuiteNative.saveFile === 'function'){
      const dataUrl=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('Gagal membaca file hasil ekspor'));reader.readAsDataURL(blob);
      });
      const encoded=String(dataUrl).split(',')[1]||'';
      const saved=JSON.parse(MySuiteNative.saveFile(encoded,'finance.xml','application/xml','Download'));
      if(!saved.ok)throw new Error(saved.error||'Gagal menyimpan file');
      toast('File finance.xml tersimpan di Downloads');
    }else{
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='finance.xml';document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
      toast('File finance.xml berhasil diekspor');
    }
  }catch(e){toast('Gagal mengekspor: '+e.message,true)}
}
function parseFinanceXLS(text){
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.querySelector('parsererror'))throw Error('File bukan Excel XML MySuite. XLS/XLSX biner belum didukung; gunakan finance.xml hasil ekspor MySuite.');
  const ns='urn:schemas-microsoft-com:office:spreadsheet';
  const worksheets=[...doc.getElementsByTagNameNS(ns,'Worksheet')];
  if(!worksheets.length)throw Error('Sheet Transaksi tidak ditemukan di file Excel XML.');
  const getRows=sheet=>[...sheet.getElementsByTagNameNS(ns,'Row')].map(row=>
    [...row.getElementsByTagNameNS(ns,'Cell')].map(cell=>{
      const data=cell.getElementsByTagNameNS(ns,'Data')[0];
      return data ? data.textContent : '';
    })
  );
  const txSheet=worksheets.find(w=>w.getAttributeNS(ns,'Name')==='Transaksi')||worksheets[0];
  const rows=getRows(txSheet);
  if(rows.length<1)throw Error('Sheet transaksi kosong.');
  const headers=rows.shift().map(x=>String(x).trim().toLowerCase());
  const idx=(...names)=>headers.findIndex(h=>names.includes(h));
  const columns={
    id:idx('id'),date:idx('tanggal','created_at'),type:idx('jenis','type'),sign:idx('arah','sign'),
    amount:idx('nominal','amount'),description:idx('keterangan','description'),category:idx('kategori','category')
  };
  if(columns.type<0||columns.amount<0||columns.description<0)
    throw Error('Kolom wajib tidak lengkap (Jenis, Nominal, Keterangan).');
  const allowed=new Set(['income','expense','debt','debt_payment','saving_deposit','saving_withdrawal']);
  const transactions=rows.filter(r=>r.some(v=>String(v).trim()!=='')).map((r,i)=>{
    const amount=Number(String(r[columns.amount]??'').replace(/\s/g,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.'));
    let type=String(r[columns.type]??'').trim().toLowerCase();
    if(['cash','vault','debt'].includes(type)&&columns.sign>=0){const sign=String(r[columns.sign]||'+').trim();type=typeOf(type,sign)}
    const description=String(r[columns.description]??'').trim();
    if(!allowed.has(type)||!Number.isSafeInteger(amount)||amount<=0||amount>1e12||!description)
      throw Error(`Data transaksi baris ${i+2} tidak valid.`);
    return {
      id:columns.id>=0 && Number.isSafeInteger(Number(r[columns.id])) && Number(r[columns.id])>0 ? Number(r[columns.id]) : i+1,
      created_at:String(r[columns.date]||new Date().toISOString().slice(0,19).replace('T',' ')),
      type,amount,description,
      category:String(r[columns.category]||'Tanpa kategori')
    };
  });
  let budgets={daily:0,weekly:0,monthly:0};
  const budgetSheet=worksheets.find(w=>w.getAttributeNS(ns,'Name')==='Budget');
  if(budgetSheet){
    const br=getRows(budgetSheet);br.shift();
    for(const row of br){const key=String(row[0]||'').trim();if(key in budgets)budgets[key]=Math.max(0,Number(row[1])||0)}
  }
  if(!transactions.length)throw Error('Tidak ada transaksi yang dapat diimpor.');
  return {transactions,budgets};
}
async function importFinanceXLS(file){
  if(!file)return;
  try{
    if(file.size>10*1024*1024)throw Error('Ukuran file maksimal 10 MB.');
    const parsed=parseFinanceXLS(await file.text());
    const total=parsed.transactions.length;
    if(!confirm(`Impor ${total} transaksi dari file Excel XML? Data transaksi dan budget saat ini akan diganti dengan isi file.`))return;
    await api('/api/import',{method:'POST',body:JSON.stringify(parsed)});
    await Promise.all([loadTransactions(),loadDashboard(),loadAnalytics(),loadBudgets(),loadLogs()]);
    toast(`${total} transaksi berhasil diimpor`);
  }catch(e){toast('Gagal mengimpor Excel XML: '+e.message,true)}
  finally{$('#financeXlsInput').value=''}
}
const financeXlsInput=$('#financeXlsInput');
if(financeXlsInput)financeXlsInput.addEventListener('change',e=>importFinanceXLS(e.target.files?.[0]));
