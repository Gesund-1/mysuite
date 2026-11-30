
const $=s=>document.querySelector(s),board=$('#board'),toast=m=>{let t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2100)};
const COLORS=['#24b8c7','#4c8eda','#55b98a','#e3a64b','#ad83d6','#d87582'];
const TYPES={
 start:{label:'Start / End',w:150,h:64,shape:'round',text:'Start / End'},
 process:{label:'Process',w:150,h:78,shape:'rect',text:'Process'},
 decision:{label:'Decision',w:160,h:100,shape:'diamond',text:'Decision'},
 io:{label:'Input / Output',w:170,h:78,shape:'parallelogram',text:'Input / Output'},
 predefined:{label:'Predefined Process',w:170,h:78,shape:'subprocess',text:'Subprocess'},
 document:{label:'Document',w:160,h:88,shape:'document',text:'Document'},
 database:{label:'Database',w:150,h:92,shape:'database',text:'Database'},
 manual:{label:'Manual Input',w:160,h:82,shape:'manual',text:'Manual Input'},
 connector:{label:'On-page Connector',w:76,h:76,shape:'circle',text:'A'},
 offpage:{label:'Off-page Connector',w:140,h:90,shape:'offpage',text:'Off-page'},
 delay:{label:'Delay',w:150,h:80,shape:'delay',text:'Delay'},
 preparation:{label:'Preparation',w:160,h:84,shape:'hex',text:'Preparation'},
 display:{label:'Display',w:160,h:82,shape:'display',text:'Display'},
 stored:{label:'Stored Data',w:160,h:82,shape:'stored',text:'Stored Data'},
 merge:{label:'Merge',w:140,h:84,shape:'triangle',text:'Merge'},
 extract:{label:'Extract',w:140,h:84,shape:'extract',text:'Extract'},
 loop:{label:'Loop Limit',w:160,h:84,shape:'loop',text:'Loop Limit'},
 annotation:{label:'Annotation',w:170,h:82,shape:'annotation',text:'Note'}
};
let diagrams=[],activeId=null,selectedNode=null,selectedEdge=null,connecting=false,connectFrom=null,drag=null,theme='dark';
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
function blank(name='Diagram 1'){return {id:uid(),name,nodes:[],edges:[],next:1}}
function active(){return diagrams.find(d=>d.id===activeId)}
function persist(){let payload={diagrams,activeId,theme};try{if(window.MySuite&&MySuite.setData)MySuite.setData('diagram-studio','workspace',JSON.stringify(payload));else localStorage.setItem('diagram:workspace',JSON.stringify(payload))}catch(e){localStorage.setItem('diagram:workspace',JSON.stringify(payload))}}
function restore(){try{let raw=window.MySuite&&MySuite.getData?MySuite.getData('diagram-studio','workspace'):localStorage.getItem('diagram:workspace');if(raw&&raw!=='null'){let p=JSON.parse(raw);diagrams=Array.isArray(p.diagrams)?p.diagrams:[];activeId=p.activeId;theme=p.theme||'dark'}}catch(e){}if(!diagrams.length){let d=blank();diagrams=[d];activeId=d.id}}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function addNode(type){let d=active(),t=TYPES[type];if(!d||!t)return;let i=d.nodes.length,n={id:d.next++,type,x:70+(i%4)*250,y:70+Math.floor(i/4)*160,w:t.w,h:t.h,text:t.text,color:COLORS[i%COLORS.length]};d.nodes.push(n);selectedNode=n.id;selectedEdge=null;render();persist()}
function shapeMarkup(n){
 let x=n.x,y=n.y,w=n.w,h=n.h,shape=TYPES[n.type]?.shape||'rect',fill=n.color;
 const rect=(rx=9)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
 switch(shape){
 case'round':return rect(32);
 case'diamond':return `<polygon points="${x+w/2},${y} ${x+w},${y+h/2} ${x+w/2},${y+h} ${x},${y+h/2}"/>`;
 case'parallelogram':return `<polygon points="${x+24},${y} ${x+w},${y} ${x+w-24},${y+h} ${x},${y+h}"/>`;
 case'subprocess':return `${rect()}<path d="M${x+16} ${y}V${y+h} M${x+w-16} ${y}V${y+h}"/>`;
 case'document':return `<path d="M${x} ${y}H${x+w}V${y+h-12} Q${x+w*.75} ${y+h+12} ${x+w/2} ${y+h-6} Q${x+w*.25} ${y+h-20} ${x} ${y+h-6}Z"/>`;
 case'database':return `<path d="M${x} ${y+12} C${x} ${y-5} ${x+w} ${y-5} ${x+w} ${y+12} V${y+h-12} C${x+w} ${y+h+5} ${x} ${y+h+5} ${x} ${y+h-12}Z M${x} ${y+12} C${x} ${y+30} ${x+w} ${y+30} ${x+w} ${y+12} M${x} ${y+h-12} C${x} ${y+h+6} ${x+w} ${y+h+6} ${x+w} ${y+h-12}"/>`;
 case'manual':return `<polygon points="${x},${y+20} ${x+w},${y} ${x+w},${y+h} ${x},${y+h}"/>`;
 case'circle':return `<circle cx="${x+w/2}" cy="${y+h/2}" r="${Math.min(w,h)/2-3}"/>`;
 case'offpage':return `<polygon points="${x},${y} ${x+w},${y} ${x+w},${y+h-24} ${x+w/2},${y+h} ${x},${y+h-24}"/>`;
 case'delay':return `<path d="M${x+22} ${y} H${x+w-30} A${h/2} ${h/2} 0 0 1 ${x+w-30} ${y+h} H${x+22}Z"/>`;
 case'hex':return `<polygon points="${x+24},${y} ${x+w-24},${y} ${x+w},${y+h/2} ${x+w-24},${y+h} ${x+24},${y+h} ${x},${y+h/2}"/>`;
 case'display':return `<path d="M${x} ${y+h/2} L${x+30} ${y} H${x+w-22} Q${x+w+18} ${y+h/2} ${x+w-22} ${y+h} H${x+30}Z"/>`;
 case'stored':return `<path d="M${x+22} ${y} H${x+w} V${y+h} H${x+22} Q${x-8} ${y+h/2} ${x+22} ${y}Z"/>`;
 case'triangle':return `<polygon points="${x+w/2},${y} ${x+w},${y+h} ${x},${y+h}"/>`;
 case'extract':return `<polygon points="${x},${y} ${x+w},${y} ${x+w/2},${y+h}"/>`;
 case'loop':return `<path d="M${x} ${y} H${x+w-25} V${y+18} H${x+w} V${y+h-18} H${x+w-25} V${y+h} H${x}Z"/>`;
 case'annotation':return `<path d="M${x} ${y} H${x+w-25} L${x+w} ${y+25} V${y+h} H${x}Z M${x+w-25} ${y} V${y+25} H${x+w}"/>`;
 default:return rect();
 }
}
function render(){
 let d=active();if(!d)return;
 $('#diagramSelect').innerHTML=diagrams.map(x=>`<option value="${x.id}" ${x.id===activeId?'selected':''}>${esc(x.name)}</option>`).join('');
 let out='<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="var(--muted)"/></marker></defs>';
 d.edges.forEach(e=>{let a=d.nodes.find(n=>n.id===e.a),b=d.nodes.find(n=>n.id===e.b);if(!a||!b)return;let x1=a.x+a.w/2,y1=a.y+a.h/2,x2=b.x+b.w/2,y2=b.y+b.h/2,midX=(x1+x2)/2,midY=(y1+y2)/2;out+=`<g class="edge" data-edge="${e.id}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${selectedEdge===e.id?'var(--accent)':'var(--muted)'}" stroke-width="${selectedEdge===e.id?5:2.5}" marker-end="url(#arrow)"/><rect x="${midX-28}" y="${midY-13}" width="56" height="24" rx="8" fill="var(--panel)" stroke="var(--line)"/><text x="${midX}" y="${midY+4}" text-anchor="middle" font-size="13" fill="var(--text)">${esc(e.label||'')}</text></g>`});
 d.nodes.forEach(n=>{let activeSel=selectedNode===n.id,fill=n.color;out+=`<g class="node" data-node="${n.id}"><g fill="${fill}" fill-opacity=".17" stroke="${activeSel?'var(--accent)':fill}" stroke-width="${activeSel?4:2}">${shapeMarkup(n)}</g>${TYPES[n.type].shape==='subprocess'?`<path d="M${n.x+16} ${n.y}V${n.y+n.h} M${n.x+n.w-16} ${n.y}V${n.y+n.h}" stroke="${fill}" fill="none" stroke-width="1.5"/>`:''}<text x="${n.x+n.w/2}" y="${n.y+n.h/2+5}" text-anchor="middle" font-size="14" fill="var(--text)">${esc(n.text)}</text></g>`});
 board.innerHTML=out;board.querySelectorAll('[data-node]').forEach(g=>g.addEventListener('pointerdown',onNodeDown));board.querySelectorAll('[data-edge]').forEach(g=>g.addEventListener('pointerdown',e=>{e.stopPropagation();selectedEdge=Number(g.dataset.edge);selectedNode=null;syncEditor();render()}));
 syncEditor();
}
function syncEditor(){let d=active(),n=d?.nodes.find(x=>x.id===selectedNode),e=d?.edges.find(x=>x.id===selectedEdge);$('#nodeText').value=n?.text||'';$('#nodeColor').value=n?.color||'#24b8c7';$('#edgeLabel').value=e?.label||'';$('#edgeLabel').disabled=!e;$('#nodeText').disabled=!n;$('#nodeColor').disabled=!n}
function pos(e){let r=board.getBoundingClientRect();return{x:(e.clientX-r.left)*1200/r.width,y:(e.clientY-r.top)*760/r.height}}
function onNodeDown(e){e.stopPropagation();let d=active(),n=d.nodes.find(x=>x.id===Number(e.currentTarget.dataset.node));if(!n)return;if(connecting){if(connectFrom===null){connectFrom=n.id;selectedNode=n.id;toast('Pilih simbol tujuan')}else if(connectFrom!==n.id){d.edges.push({id:d.next++,a:connectFrom,b:n.id,label:''});connectFrom=null;connecting=false;$('#connect').classList.remove('primary');selectedNode=null;persist();render();toast('Konektor dibuat')}return}
 selectedNode=n.id;selectedEdge=null;let p=pos(e);drag={id:n.id,dx:p.x-n.x,dy:p.y-n.y};syncEditor();render();board.setPointerCapture(e.pointerId)}
board.addEventListener('pointermove',e=>{if(!drag)return;let d=active(),n=d.nodes.find(x=>x.id===drag.id),p=pos(e);if(n){n.x=Math.max(0,Math.min(1200-n.w,p.x-drag.dx));n.y=Math.max(0,Math.min(760-n.h,p.y-drag.dy));render()}});
board.addEventListener('pointerup',()=>{if(drag){drag=null;persist()}});
board.addEventListener('pointerdown',e=>{if(e.target===board){selectedNode=null;selectedEdge=null;syncEditor();render()}});
$('#palette').addEventListener('click',e=>{let b=e.target.closest('[data-type]');if(b)addNode(b.dataset.type)});
$('#diagramSelect').onchange=e=>{activeId=e.target.value;selectedNode=selectedEdge=null;render();persist()};
$('#newDiagram').onclick=()=>{let d=blank('Diagram '+(diagrams.length+1));diagrams.push(d);activeId=d.id;selectedNode=selectedEdge=null;render();persist()};
$('#renameDiagram').onclick=()=>{let d=active();if(!d)return;let n=prompt('Nama diagram:',d.name);if(n&&n.trim()){d.name=n.trim().slice(0,70);render();persist()}};
$('#duplicateDiagram').onclick=()=>{let d=active();if(!d)return;let copy=JSON.parse(JSON.stringify(d));copy.id=uid();copy.name=(d.name+' (Salinan)').slice(0,70);copy.nodes.forEach(n=>{n.id=copy.next++;n.x=Math.min(1200-n.w,n.x+30);n.y=Math.min(760-n.h,n.y+30)});let map=new Map(d.nodes.map((n,i)=>[n.id,copy.nodes[i].id]));copy.edges.forEach(e=>{e.id=copy.next++;e.a=map.get(e.a);e.b=map.get(e.b)});diagrams.push(copy);activeId=copy.id;selectedNode=selectedEdge=null;render();persist();toast('Diagram diduplikasi')};
$('#deleteDiagram').onclick=()=>{if(diagrams.length===1){if(!confirm('Ini diagram terakhir. Hapus isinya saja?'))return;let d=active();d.nodes=[];d.edges=[];d.next=1}else{let d=active();if(!confirm(`Hapus diagram "${d.name}" beserta isinya? Diagram lain tidak akan terhapus.`))return;diagrams=diagrams.filter(x=>x.id!==d.id);activeId=diagrams[0].id}selectedNode=selectedEdge=null;render();persist();toast('Diagram dihapus')};
$('#connect').onclick=()=>{connecting=!connecting;connectFrom=null;$('#connect').classList.toggle('primary',connecting);$('#hint').textContent=connecting?'Pilih simbol asal lalu simbol tujuan untuk membuat konektor.':'Mode konektor dimatikan.'};
$('#deleteNode').onclick=()=>{let d=active();if(!selectedNode){toast('Pilih bentuk dahulu');return}d.nodes=d.nodes.filter(n=>n.id!==selectedNode);d.edges=d.edges.filter(e=>e.a!==selectedNode&&e.b!==selectedNode);selectedNode=null;render();persist();toast('Bentuk dihapus')};
$('#deleteEdge').onclick=()=>{let d=active();if(!selectedEdge){toast('Pilih garis konektor dahulu');return}d.edges=d.edges.filter(e=>e.id!==selectedEdge);selectedEdge=null;render();persist();toast('Konektor dihapus')};
$('#clearDiagram').onclick=()=>{let d=active();if(!confirm(`Kosongkan semua isi diagram "${d.name}"? Diagram lain tetap aman.`))return;d.nodes=[];d.edges=[];d.next=1;selectedNode=selectedEdge=null;render();persist()};
$('#apply').onclick=()=>{let d=active(),n=d.nodes.find(x=>x.id===selectedNode),e=d.edges.find(x=>x.id===selectedEdge);if(n){n.text=$('#nodeText').value.trim()||TYPES[n.type].label;n.color=$('#nodeColor').value}else if(e){e.label=$('#edgeLabel').value.trim()}else{toast('Pilih bentuk atau konektor');return}render();persist();toast('Properti disimpan')};
$('#clearSelection').onclick=()=>{selectedNode=selectedEdge=null;render()};
$('#save').onclick=()=>{persist();toast('Semua diagram disimpan')};
$('#theme').onclick=()=>{theme=theme==='light'?'dark':'light';document.documentElement.dataset.theme=theme;persist()};
$('#export').onclick=async()=>{
 const d=active();if(!d)return;
 try{
  const light=theme==='light',colors={'var(--bg)':light?'#f3f6fb':'#0b1220','var(--panel)':light?'#ffffff':'#111c2e','var(--panel2)':light?'#edf2f8':'#17243a','var(--text)':light?'#182438':'#e8eef8','var(--muted)':light?'#61728a':'#9aabc2','var(--line)':light?'#d8e1ec':'#293b55','var(--accent)':light?'#087f8c':'#24b8c7'};
  const clone=board.cloneNode(true);clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width','2400');clone.setAttribute('height','1520');
  clone.querySelectorAll('*').forEach(el=>['fill','stroke'].forEach(attr=>{let v=el.getAttribute(attr);if(v&&colors[v])el.setAttribute(attr,colors[v])}));
  clone.querySelectorAll('text').forEach(t=>t.setAttribute('fill',colors['var(--text)']));
  clone.querySelectorAll('line').forEach(l=>{let v=l.getAttribute('stroke');if(v==='var(--muted)')l.setAttribute('stroke',colors['var(--muted)']);if(v==='var(--accent)')l.setAttribute('stroke',colors['var(--accent)'])});
  const svg=new XMLSerializer().serializeToString(clone),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'})),img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Gagal merender diagram'));img.src=url});
  const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1520;const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas tidak tersedia');ctx.fillStyle=colors['var(--bg)'];ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Gagal membuat PNG')),'image/png'));
  const safe=(d.name.replace(/[^a-z0-9-_]/gi,'_')||'diagram')+'.png';
  if(window.MySuiteNative?.saveFile){const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('Gagal membaca PNG'));r.readAsDataURL(blob)});const result=JSON.parse(MySuiteNative.saveFile(data.split(',')[1],safe,'image/png','Download'));if(!result.ok)throw new Error(result.error||'Gagal menyimpan PNG');toast('PNG tersimpan di Downloads')}
  else{const out=URL.createObjectURL(blob),a=document.createElement('a');a.href=out;a.download=safe;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(out),1500);toast('PNG berhasil diunduh')}
 }catch(e){toast(e.message||'Gagal mengekspor PNG')}
};
restore();document.documentElement.dataset.theme=theme;render();persist();
