import {localInput,wit,csv,nextDate,bySearch,zone} from './model.js';

const $=id=>document.getElementById(id);
const incident=$('incident'), filters=$('filters');
const el=(tag,content,cls)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;if(cls)node.className=cls;return node;};
const timeFmt=new Intl.DateTimeFormat('id-ID',{timeZone:zone,timeStyle:'medium'});
const clock=()=>{$('clock').textContent=timeFmt.format(new Date())+' WIT';};
clock();setInterval(clock,1000);
let config,session,refreshing,demo=false, assets=[], keyMap=new Map(), scoped={search:'',ulp:'',from:'',to:''};
let view='all',page=0, generation=0, recoveryId, pendingId;
const pageSize=20;
const sessionKey='monitoring-keypoint-session';
const demoKey='monitoring-keypoint-demo-incidents';
const demoAssets=[
 {id:1,name:'LBS CONTOH 01',ulp:'ULP CONTOH',feeder:'PENYULANG A',media:'Modem',active:true},
 {id:2,name:'RECLOSER CONTOH 02',ulp:'ULP CONTOH',feeder:'PENYULANG B',media:'FO',active:true},
];
const names={all:'Daftar kejadian',open:'Belum pulih',closed:'Sudah pulih'};
const message=(id,msg='')=>{$(id).textContent=msg;};
const getDemo=()=>JSON.parse(localStorage.getItem(demoKey)||'[]');
const saveDemo=rows=>localStorage.setItem(demoKey,JSON.stringify(rows));

async function auth(path,data) {
  const res=await fetch(config.url+'/auth/v1/'+path,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const payload=await res.json();
  if(!res.ok) throw new Error(payload.msg||payload.message||'Autentikasi gagal.');
  return payload;
}
function remember(value) {
  session=value;
  sessionStorage.setItem(sessionKey,JSON.stringify(value));
}
async function ensureSession() {
  if(!session) throw new Error('Sesi belum tersedia. Masuk kembali.');
  if(session.expires_at>Date.now()/1000+45) return;
  refreshing ||= auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token})
    .then(remember).catch(e=>{resetSession();throw e;}).finally(()=>{refreshing=undefined;});
  await refreshing;
}
async function api(path,options={}) {
  await ensureSession();
  const response=await fetch(config.url+'/rest/v1/'+path,{
    ...options,headers:{apikey:config.key,Authorization:'Bearer '+session.access_token,
      'Content-Type':'application/json',...options.headers}
  });
  if(!response.ok){const e=await response.json().catch(()=>({}));const err=new Error(e.message||'Permintaan gagal ('+response.status+').');err.code=e.code;throw err;}
  return response;
}
function resetSession() {
  generation++;session=undefined;demo=false;
  sessionStorage.removeItem(sessionKey);
  assets=[];keyMap.clear();$('rows').replaceChildren();
  for(const id of ['entry','detail']) if($(id).open) $(id).close();
  $('login').hidden=false;$('workspace').hidden=true;$('account').hidden=true;
}
async function start() {
  let operator='Operator demo';
  if(demo) assets=demoAssets;
  else {
    await ensureSession();
    const q=new URLSearchParams({select:'operator_name,enabled',user_id:'eq.'+session.user.id});
    const membership=await (await api('operators?'+q)).json();
    if(!membership[0]?.enabled) throw new Error('Akun ini belum diaktifkan sebagai operator DCC.');
    operator=membership[0].operator_name;
    assets=[];
    for(let offset=0;;offset+=500){
      const q=new URLSearchParams({select:'id,name,ulp,feeder,media,active',order:'name.asc,id.asc',limit:'500',offset:String(offset)});
      const batch=await (await api('keypoints?'+q)).json();assets.push(...batch);
      if(batch.length<500)break;
    }
  }
  keyMap=new Map(assets.map(k=>[String(k.id),k]));
  filters.reset();scoped={search:'',ulp:'',from:'',to:''};view='all';page=0;
  setNav();
  filters.elements.ulp.replaceChildren(new Option('Semua ULP',''),...[...new Set(assets.map(k=>k.ulp))].sort().map(k=>new Option(k,k)));
  $('operator').textContent=operator;
  $('demo-banner').hidden=!demo;$('login').hidden=true;$('workspace').hidden=false;$('account').hidden=false;
  $('new').disabled=!assets.some(k=>k.active);
  await refresh();
}
$('signin').addEventListener('submit',async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;message('login-message');
  const f=new FormData(e.currentTarget);
  try{remember(await auth('token?grant_type=password',{email:f.get('email').trim(),password:f.get('password')}));$('signin').reset();await start();}
  catch(err){resetSession();message('login-message',err.message);}
  finally{btn.disabled=false;}
});
$('demo').onclick=async()=>{demo=true;try{await start();}catch(e){message('login-message',e.message);}};
$('logout').onclick=async()=>{
  const token=session?.access_token;
  resetSession();message('login-message');
  if(token)fetch(config.url+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+token}}).catch(()=>{});
};
function query(scope,status='all') {
  const q=new URLSearchParams();
  if(status!=='all')q.set('restored_at',status==='open'?'is.null':'not.is.null');
  if(scope.from) q.append('occurred_at','gte.'+scope.from+'T00:00:00+09:00');
  if(scope.to) q.append('occurred_at','lt.'+nextDate(scope.to)+'T00:00:00+09:00');
  return q;
}
function matches(row,scope,status,ids) {
  if(ids&&!ids.includes(String(row.keypoint_id)))return false;
  if(status==='open'&&row.restored_at||status==='closed'&&!row.restored_at)return false;
  const day=localInput(new Date(row.occurred_at)).slice(0,10);
  return (!scope.from||day>=scope.from)&&(!scope.to||day<=scope.to);
}
const filteredIds=scope=>scope.search||scope.ulp?assets.filter(k=>(!scope.ulp||scope.ulp===k.ulp)&&bySearch(k,scope.search)).map(k=>String(k.id)):null;
async function rows(scope,status,offset,limit) {
  const ids=filteredIds(scope);
  if(ids?.length===0)return {items:[],total:0};
  if(demo){
    const all=getDemo().filter(row=>matches(row,scope,status,ids)).sort((a,b)=>Date.parse(b.occurred_at)-Date.parse(a.occurred_at)||a.id.localeCompare(b.id));
    return {items:all.slice(offset,offset+limit),total:all.length};
  }
  const q=query(scope,status);
  q.set('select','*');q.set('order','occurred_at.desc,id.desc');q.set('offset',offset);q.set('limit',limit);
  if(ids)q.set('keypoint_id','in.('+ids.join(',')+')');
  const response=await api('incidents?'+q,{headers:{Prefer:'count=exact'}});
  return {items:await response.json(),total:Number(response.headers.get('content-range')?.split('/').at(-1)||0)};
}
async function count(scope,status) {
  if(demo)return getDemo().filter(r=>matches(r,scope,status,null)).length;
  const q=query(scope,status);q.set('select','id');q.set('limit','1');
  const res=await api('incidents?'+q,{method:'HEAD',headers:{Prefer:'count=exact'}});
  return Number(res.headers.get('content-range')?.split('/').at(-1)||0);
}
async function refresh() {
  const id=++generation;
  $('prev').disabled=$('next').disabled=true;message('message');
  $('rows').replaceChildren();$('empty').hidden=false;$('empty').textContent='Memuat kejadian…';
  try{
    const batch=await rows(scoped,view,page*pageSize,pageSize);
    if(id!==generation)return;
    if(page>0&&page*pageSize>=batch.total){page=Math.max(0,Math.ceil(batch.total/pageSize)-1);return refresh();}
    $('rows').replaceChildren(...batch.items.map(render));
    $('empty').hidden=!!batch.items.length;
    $('empty').textContent=assets.length?'Belum ada kejadian yang cocok.':'Inventaris belum diimpor. Hubungi admin.';
    $('page-info').textContent=batch.total?((page*pageSize+1)+'–'+(page*pageSize+batch.items.length)+' dari '+batch.total+' kejadian'):'0 kejadian';
    $('prev').disabled=page===0;$('next').disabled=(page+1)*pageSize>=batch.total;
  }catch(e){if(id===generation){$('empty').textContent='Daftar tidak dapat dimuat.';message('message',e.message);}}
  const today=localInput().slice(0,10);
  const counts=await Promise.allSettled([count({from:today,to:today},'all'),count({},'open'),count({},'closed')]);
  if(id===generation)counts.forEach((n,i)=>{$(['today','open-count','closed-count'][i]).textContent=n.status==='fulfilled'?n.value:'—';});
}
function render(r) {
  const k=keyMap.get(String(r.keypoint_id));
  const simple=(value,detail)=>{const td=el('td',value);if(detail)td.append(el('small',detail));return td;};
  const row=el('tr'),status=el('td'),action=el('td');
  status.append(el('span',r.restored_at?'Sudah pulih':'Belum pulih','pill'+(r.restored_at?' good':'')));
  const button=el('button','Detail','secondary');button.onclick=()=>showDetail(r);action.append(button);
  row.append(simple(wit(r.occurred_at)),simple(k?.name||'Keypoint #'+r.keypoint_id,k&&k.ulp+' · '+k.feeder),
    simple(r.operation),simple(r.symptom,r.cause),simple(r.local_method,r.local_result),status,action);
  return row;
}
function setNav() {
  $('list-title').textContent=names[view];
  document.querySelectorAll('.nav').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view));});
}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>{view=b.dataset.view;page=0;setNav();refresh();});
filters.onsubmit=e=>{
  e.preventDefault();const scope=Object.fromEntries(new FormData(filters));
  if(scope.from&&scope.to&&scope.from>scope.to){message('message','Tanggal mulai harus sebelum atau sama dengan tanggal akhir.');return;}
  scoped=scope;page=0;refresh();
};
filters.onreset=()=>setTimeout(()=>filters.requestSubmit(),0);
$('prev').onclick=()=>{if(page){page--;refresh();}};
$('next').onclick=()=>{page++;refresh();};
function available() {
  const k=incident.elements.keypoint;const previous=k.value;
  const filtered=assets.filter(a=>a.active&&bySearch(a,$('key-search').value));
  k.replaceChildren(...filtered.map(a=>new Option(a.name+' · '+a.feeder+' · '+a.ulp,a.id)));
  if(filtered.some(a=>String(a.id)===previous))k.value=previous;
  else if(filtered.length===1)k.selectedIndex=0;
  else k.selectedIndex=-1;
  showMeta();
}
function showMeta() {
  const k=keyMap.get(incident.elements.keypoint.value);
  message('key-meta',k?[k.ulp,k.feeder,k.media].join(' · '):'Pilih keypoint untuk melihat ULP, penyulang, dan media.');
}
$('new').onclick=()=>{
  incident.reset();pendingId=crypto.randomUUID();$('key-search').value='';available();
  incident.elements.occurred.value=localInput();incident.elements.local_result.disabled=true;
  message('entry-message');$('entry').showModal();$('key-search').focus();
};
$('key-search').oninput=available;incident.elements.keypoint.onchange=showMeta;
incident.elements.local_method.onchange=()=>{
  const off=incident.elements.local_method.value==='Belum dilakukan';
  incident.elements.local_result.disabled=off;
  if(off)incident.elements.local_result.value='Belum diketahui';
};
document.querySelectorAll('.dismiss').forEach(b=>b.onclick=()=>b.closest('dialog').close());
incident.onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;
  const f=new FormData(incident);const when=new Date(f.get('occurred')+':00+09:00');
  if(!Number.isFinite(when.getTime())||when.getTime()>Date.now()+120000){message('entry-message','Waktu kejadian (WIT) harus valid dan tidak boleh melebihi waktu sekarang.');return;}
  const k=keyMap.get(f.get('keypoint'));
  if(!k?.active){message('entry-message','Pilih keypoint aktif.');return;}
  const record={id:pendingId,keypoint_id:k.id,occurred_at:when.toISOString(),operation:f.get('operation'),symptom:f.get('symptom'),
    cause:f.get('cause'),local_method:f.get('local_method'),local_result:f.get('local_result')||'Belum diketahui',note:f.get('note').trim()};
  btn.disabled=true;message('entry-message');
  try{
    if(demo){const current=getDemo();if(!current.some(r=>r.id===record.id))saveDemo([...current,{...record,operator_name:'Operator demo',restored_at:null}]);}
    else try{await api('incidents',{method:'POST',body:JSON.stringify(record),headers:{Prefer:'return=minimal'}});}
    catch(err){if(err.code!=='23505')throw err;}
    $('entry').close();page=0;await refresh();message('message','Kejadian tersimpan.');
  }catch(err){message('entry-message','Gagal simpan. '+err.message);}
  finally{btn.disabled=false;}
};
function showDetail(r) {
  const k=keyMap.get(String(r.keypoint_id));recoveryId=r.id;
  $('detail-title').textContent=k?.name||'Keypoint #'+r.keypoint_id;
  $('restore').reset();message('detail-message');
  $('restore').elements.method.value=r.local_method;
  $('restore').elements.result.value=r.local_result;
  $('restore-fields').hidden=$('restore-button').hidden=!!r.restored_at;
  $('restore').elements.resolution.required=!r.restored_at;
  const data={'Waktu kejadian':wit(r.occurred_at),'ULP / Penyulang':k&&k.ulp+' / '+k.feeder,Perintah:r.operation,Gejala:r.symptom,Penyebab:r.cause,
    'Kontrol lokal':r.local_method+' · '+r.local_result,'Operator pencatat':r.operator_name,'Catatan operator':r.note,Status:r.restored_at?'Pulih pada '+wit(r.restored_at):'Belum pulih',
    'Hasil uji SCADA':r.resolution};
  $('detail-data').replaceChildren(...Object.entries(data).flatMap(([k,v])=>[el('dt',k),el('dd',v||'—')]));
  $('detail').showModal();
}
$('save-local').onclick=async()=>{
  const id=recoveryId;
  const {method,result}=$('restore').elements;
  const value=method.value;
  const outcome=value==='Belum dilakukan'?'Belum diketahui':result.value;
  $('save-local').disabled=true;message('detail-message');
  try{
    if(demo)saveDemo(getDemo().map(r=>r.id===id?{...r,local_method:value,local_result:outcome}:r));
    else {
      const changed=await (await api('rpc/record_local_control',{method:'POST',body:JSON.stringify({incident_id:id,method:value,result:outcome})})).json();
      if(!changed)throw new Error('Kejadian tidak ditemukan.');
    }
    $('detail').close();await refresh();message('message','Tindak lanjut lokal tersimpan.');
  }catch(err){message('detail-message',err.message);}
  finally{$('save-local').disabled=false;}
};
$('restore').onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;const note=$('restore').elements.resolution.value.trim();
  if(!note){message('detail-message','Isi hasil uji SCADA terlebih dahulu.');return;}
  btn.disabled=true;
  try{
    if(demo)saveDemo(getDemo().map(r=>r.id===recoveryId&&!r.restored_at?{...r,restored_at:new Date().toISOString(),resolution:note}:r));
    else {
      const changed=await (await api('rpc/mark_scada_restored',{method:'POST',body:JSON.stringify({incident_id:recoveryId,recovery_note:note})})).json();
      if(!changed){message('detail-message','Catatan mungkin sudah dipulihkan operator lain. Tutup detail dan muat ulang daftar.');refresh();return;}
    }
    $('detail').close();await refresh();
  }catch(err){message('detail-message',err.message);}
  finally{btn.disabled=false;}
};
$('reload').onclick=refresh;
$('export').onclick=async()=>{
  $('export').disabled=true;
  try{
    const scope={...scoped},state=view;
    const lines=[['Waktu WIT','ULP','Penyulang','Keypoint','Perintah','Gejala','Penyebab','Metode lokal','Hasil lokal','Status','Pulih WIT','Hasil uji','Operator','Catatan'].map(csv).join(',')];
    for(let offset=0;;offset+=500){
      const {items,total}=await rows(scope,state,offset,500);
      for(const r of items){
        const k=keyMap.get(String(r.keypoint_id));
        lines.push([wit(r.occurred_at),k?.ulp,k?.feeder,k?.name,r.operation,r.symptom,r.cause,r.local_method,r.local_result,
          r.restored_at?'Sudah pulih':'Belum pulih',r.restored_at?wit(r.restored_at):'',r.resolution,r.operator_name,r.note].map(csv).join(','));
      }
      if(offset+items.length>=total||!items.length)break;
    }
    const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=el('a');link.href=url;link.download='kejadian-keypoint-'+localInput().slice(0,10)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(err){message('message',err.message);}
  finally{$('export').disabled=false;}
};
async function boot() {
  try{
    const res=await fetch('/api/config',{cache:'no-store'});config=await res.json();
    if(!config.url||!config.key){$('signin').hidden=true;$('demo').hidden=false;message('login-message','Supabase belum dikonfigurasi.');return;}
    session=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
    if(session)await start();
  }catch(err){resetSession();message('login-message',err.message);}
}
boot();
