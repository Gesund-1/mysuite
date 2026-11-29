const icons={music:'♫',finance:'▤',vault:'▣'};
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function render(){let list=[];try{list=JSON.parse(MySuite.plugins())||[]}catch(e){};document.getElementById('count').textContent=`${list.length} plugin`;document.getElementById('empty').style.display=list.length?'none':'block';document.getElementById('plugins').innerHTML=list.map(p=>`<article class="plugin"><div class="plugin-top"><div class="ico">${icons[p.id]||'◈'}</div><div><h3>${esc(p.name)}</h3><p>Versi ${esc(p.version)} · ${p.enabled?'Aktif':'Nonaktif'}</p></div></div><div class="actions"><button class="open" onclick="MySuite.openPlugin('${esc(p.id)}')">Buka</button><button class="update" onclick="updateOne('${esc(p.id)}')">Update</button><button class="delete" onclick="removeOne('${esc(p.id)}','${esc(p.name)}')">Hapus</button></div></article>`).join('')}
function updateOne(id){if(confirm('Pilih ZIP versi baru untuk plugin '+id+'?'))MySuite.updatePlugin(id)}
function removeOne(id,name){if(confirm('Hapus plugin '+name+' dari MySuite?'))MySuite.deletePlugin(id)}
render();
window.addEventListener('load',()=>{const splash=document.getElementById('app-loading');if(splash){splash.classList.add('hide');setTimeout(()=>splash.remove(),450)}});
