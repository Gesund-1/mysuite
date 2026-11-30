
const $=s=>document.querySelector(s), toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)};
function save(k,v){try{if(window.MySuite&&MySuite.setData)MySuite.setData('qr-studio',k,JSON.stringify(v));else localStorage.setItem('qr:'+k,JSON.stringify(v))}catch(e){localStorage.setItem('qr:'+k,JSON.stringify(v))}}
function load(k,d){try{let x=window.MySuite&&MySuite.getData?MySuite.getData('qr-studio',k):localStorage.getItem('qr:'+k);return x&&x!=='null'?JSON.parse(x):d}catch(e){try{return JSON.parse(localStorage.getItem('qr:'+k))??d}catch(_){return d}}}
const EXP=[{t:26,d:19,e:7},{t:44,d:34,e:10},{t:70,d:55,e:15},{t:100,d:80,e:20},{t:134,d:108,e:26},{t:172,d:136,e:18},{t:196,d:156,e:20},{t:242,d:194,e:24},{t:292,d:232,e:30},{t:346,d:274,e:18}];
function gfMul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);if((y>>>i)&1)z^=x}return z}
function rsDiv(degree){let p=[1],root=1;for(let i=0;i<degree;i++){let n=Array(p.length+1).fill(0);for(let j=0;j<p.length;j++){n[j]^=p[j];n[j+1]^=gfMul(p[j],root)}p=n;root=gfMul(root,2)}return p.slice(1)}
function rsRemainder(data,div){let r=Array(div.length).fill(0);for(const b of data){let f=b^r.shift();r.push(0);for(let i=0;i<r.length;i++)r[i]^=gfMul(div[i],f)}return r}
function bch(v,poly){let x=v;while((function(n){let c=0;while(n){c++;n>>=1}return c})(x)>=(function(n){let c=0;while(n){c++;n>>=1}return c})(poly))x^=poly<<(function(n){let c=0;while(n){c++;n>>=1}return c})(x)-(function(n){let c=0;while(n){c++;n>>=1}return c})(poly);return x}
function makeQR(text){
 const bytes=Array.from(new TextEncoder().encode(text));let ver=EXP.findIndex((q,i)=>bytes.length<=Math.floor((q.d*8-4-(i<9?8:16))/8))+1;
 if(!ver)throw Error('Teks terlalu panjang. Maksimal sekitar 270 byte.');
 const spec=EXP[ver-1], bits=[];
 const put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1)};
 put(4,4);put(bytes.length,ver<10?8:16);bytes.forEach(b=>put(b,8));
 const cap=spec.d*8;put(0,Math.min(4,cap-bits.length));while(bits.length%8)bits.push(0);
 let data=[];for(let i=0;i<bits.length;i+=8){let v=0;for(let j=0;j<8;j++)v=(v<<1)|(bits[i+j]||0);data.push(v)}
 for(let p=0;data.length<spec.d;p++)data.push(p%2?0x11:0xec);
 let blocks=[];
 if(ver<=5)blocks=[data];
 else if(ver===6)blocks=[data.slice(0,68),data.slice(68)];
 else if(ver===7)blocks=[data.slice(0,78),data.slice(78)];
 else if(ver===8)blocks=[data.slice(0,97),data.slice(97)];
 else if(ver===9)blocks=[data.slice(0,116),data.slice(116)];
 else blocks=[data.slice(0,68),data.slice(68,136),data.slice(136,205),data.slice(205)];
 const div=rsDiv(spec.e), ecc=blocks.map(b=>rsRemainder(b,div)), code=[];
 for(let i=0;i<Math.max(...blocks.map(b=>b.length));i++)blocks.forEach(b=>{if(i<b.length)code.push(b[i])});
 for(let i=0;i<spec.e;i++)ecc.forEach(b=>code.push(b[i]));
 const n=ver*4+17, m=Array.from({length:n},()=>Array(n).fill(null)), putm=(x,y,v)=>{if(x>=0&&y>=0&&x<n&&y<n)m[y][x]=!!v};
 function finder(x,y){for(let dy=-1;dy<=7;dy++)for(let dx=-1;dx<=7;dx++){let xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=n||yy>=n)continue;let on=dx>=0&&dx<=6&&dy>=0&&dy<=6&&(dx===0||dx===6||dy===0||dy===6||(dx>=2&&dx<=4&&dy>=2&&dy<=4));putm(xx,yy,on)}}
 finder(0,0);finder(n-7,0);finder(0,n-7);
 for(let i=8;i<n-8;i++){if(m[6][i]===null)putm(i,6,i%2===0);if(m[i][6]===null)putm(6,i,i%2===0)}
 const align=ver===1?[]:ver===2?[6,18]:ver===3?[6,22]:ver===4?[6,26]:ver===5?[6,30]:ver===6?[6,34]:ver===7?[6,22,38]:ver===8?[6,24,42]:ver===9?[6,26,46]:[6,28,50];
 for(const y of align)for(const x of align){if(m[y][x]!==null)continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)putm(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
 function format(mask){let d=(1<<3)|mask, rem=bch(d<<10,0x537), v=((d<<10)|rem)^0x5412;for(let i=0;i<15;i++){let bit=(v>>>i)&1;let a=i<6?i:i<8?i+1:n-15+i;let b=i<8?n-i-1: i<9?15-i:15-i;putm(8,a,bit);putm(b,8,bit)}putm(8,n-8,1)}
 if(ver>=7){let v=ver, rem=bch(v<<12,0x1f25), z=(v<<12)|rem;for(let i=0;i<18;i++){let bit=(z>>>i)&1;let a=n-11+i%3,b=Math.floor(i/3);putm(a,b,bit);putm(b,a,bit)}}
 const reserved=m.map(row=>row.map(v=>v!==null));
 function place(){let k=0,up=true;for(let right=n-1;right>=1;right-=2){if(right===6)right--;for(let vert=0;vert<n;vert++){let y=up?n-1-vert:vert;for(let j=0;j<2;j++){let x=right-j;if(m[y][x]===null){let bit=k<code.length*8?((code[k>>>3]>>>(7-(k&7)))&1):0;m[y][x]=!!bit;k++}}}up=!up}}
 place();
 function maskAt(mask,x,y){switch(mask){case 0:return (x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return (x+y)%3===0;case 4:return (Math.floor(y/2)+Math.floor(x/3))%2===0;case 5:return (x*y)%2+(x*y)%3===0;case 6:return ((x*y)%2+(x*y)%3)%2===0;default:return ((x+y)%2+(x*y)%3)%2===0}}
 function penalty(a){let p=0;for(let y=0;y<n;y++){for(let x=0;x<n;x++){let same=0;for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if(dx||dy){let xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<n&&yy<n&&a[yy][xx]===a[y][x])same++}if(same>5)p+=same-5}}for(let y=0;y<n;y++)for(let x=0;x<n-10;x++){let s=a[y].slice(x,x+11).map(Boolean).join('');if(s==='10111010000'||s==='00001011101')p+=40}for(let x=0;x<n;x++)for(let y=0;y<n-10;y++){let s='';for(let j=0;j<11;j++)s+=a[y+j][x]?'1':'0';if(s==='10111010000'||s==='00001011101')p+=40}let dark=a.flat().filter(Boolean).length,total=n*n;p+=Math.floor(Math.abs(dark*100/total-50)/5)*10;return p}
 let best=null,bestP=Infinity;
 for(let mask=0;mask<8;mask++){let a=m.map(r=>r.slice());for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!reserved[y][x]&&maskAt(mask,x,y))a[y][x]=!a[y][x];m.forEach((r,y)=>r.forEach((v,x)=>m[y][x]=reserved[y][x]?v:a[y][x]));format(mask);let p=penalty(m);if(p<bestP){bestP=p;best=m.map(r=>r.slice())}m.forEach((r,y)=>r.forEach((v,x)=>m[y][x]=reserved[y][x]?v:null));place()}
 return best;
}
function draw(){const text=$('#content').value.trim();if(!text){toast('Masukkan teks atau URL');return}try{const matrix=makeQR(text),n=matrix.length,quiet=4,size=n+8,fg=$('#fg').value,bg=$('#bgc').value;let rects='';matrix.forEach((r,y)=>r.forEach((v,x)=>{if(v)rects+=`<rect x="${x+4}" y="${y+4}" width="1" height="1"/>`}));const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${bg}"/><g fill="${fg}">${rects}</g></svg>`;$('#preview').innerHTML=svg;$('#preview').dataset.svg=svg;$('#meta').textContent=`QR ${n} × ${n} • ${new TextEncoder().encode(text).length} byte`;save('last',{text,fg,bg});}catch(e){toast(e.message)}}
async function download(){
 const svg=$('#preview').dataset.svg;if(!svg){toast('Buat QR terlebih dahulu');return}
 try{
  const source=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Gagal merender QR')) ;img.src=source});
  const scale= Math.max(1,Math.min(16,Math.floor(2048/img.width)));
  const canvas=document.createElement('canvas');canvas.width=img.width*scale;canvas.height=img.height*scale;
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas tidak tersedia');
  ctx.imageSmoothingEnabled=false;ctx.fillStyle=$('#bgc').value;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(source);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Gagal membuat PNG')),'image/png'));
  if(window.MySuiteNative?.saveFile){
   const dataUrl=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('Gagal membaca PNG'));r.readAsDataURL(blob)});
   const result=JSON.parse(MySuiteNative.saveFile(dataUrl.split(',')[1],'qr-studio.png','image/png','Download'));
   if(!result.ok)throw new Error(result.error||'Gagal menyimpan PNG');
   toast('QR PNG tersimpan di Downloads');
  }else{
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='qr-studio.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('QR PNG berhasil diunduh');
  }
 }catch(e){toast(e.message||'Gagal mengekspor PNG')}
}
$('#generate').onclick=draw;$('#download').onclick=download;$('#clear').onclick=()=>{$('#content').value='';$('#preview').innerHTML='<div class="empty">QR Code akan tampil di sini</div>';$('#preview').dataset.svg='';$('#meta').textContent=''};
$('#theme').onclick=()=>{let t=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=t;save('theme',t)};
const old=load('last',null);if(old){$('#content').value=old.text;$('#fg').value=old.fg;$('#bgc').value=old.bg;draw()}document.documentElement.dataset.theme=load('theme','dark');
