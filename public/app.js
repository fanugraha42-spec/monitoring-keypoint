import {dashboardPeriod,summarizeDashboard,paintDashboard} from './dashboard.js';
import {localInput,wit,nextDate,bySearch,zone} from './model.js';

const $=id=>document.getElementById(id);
const incident=$('incident'), filters=$('filters');
const el=(tag,content,cls)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;if(cls)node.className=cls;return node;};
const timeFmt=new Intl.DateTimeFormat('id-ID',{timeZone:zone,timeStyle:'medium'});
const clock=()=>{$('clock').textContent=timeFmt.format(new Date())+' WIT';};
clock();setInterval(clock,1000);
let recorderReady=false, otherControlReady=false;
let assets=[], keyMap=new Map(), scoped={search:'',ulp:'',from:'',to:''};
let view='dashboard',page=0, generation=0, recoveryId, pendingId;
const pageSize=20;
const displayOperation=value=>value==='Open dan Close'?'Open + Close':value;
const names={all:'Seluruh Kejadian',open:'Belum diatasi',closed:'Sudah diatasi'};
const message=(id,msg='')=>{$(id).textContent=msg;};

async function api(path,options={}) {
  const [resource, encoded='']=path.split('?');
  const q=new URLSearchParams(encoded);
  q.set('resource',resource);
  const response=await fetch('/api/config?'+q,{
    ...options,headers:{'Content-Type':'application/json',...options.headers}
  });
  if(!response.ok){
    const e=await response.json().catch(()=>({}));
    const err=new Error(e.message||'Permintaan gagal ('+response.status+').');err.code=e.code;throw err;
  }
  return response;
}
async function start() {
  assets=[];
  for(let offset=0;;offset+=500){
    const q=new URLSearchParams({order:'name.asc,id.asc',limit:'500',offset:String(offset)});
    const batch=await (await api('keypoints?'+q)).json();assets.push(...batch);
    if(batch.length<500)break;
  }
  keyMap=new Map(assets.map(k=>[String(k.id),k]));
  setNav();
  filters.elements.ulp.replaceChildren(new Option('Semua ULP',''),...[...new Set(assets.map(k=>k.ulp))].sort().map(k=>new Option(k,k)));
  const capabilities=await api('recorder').then(r=>r.json()).catch(()=>({}));
  recorderReady=capabilities.enabled===true;
  otherControlReady=capabilities.otherControl===true;
  $('other-control-option').hidden=!otherControlReady;
  $('other-control-option').querySelector('input').disabled=!otherControlReady;
  $('new').disabled=!assets.some(k=>k.active);
  await refresh();
}
function query(scope,status='all') {
  const q=new URLSearchParams();
  if(status!=='all')q.set('restored_at',status==='open'?'is.null':'not.is.null');
  if(scope.from) q.append('occurred_at','gte.'+scope.from+'T00:00:00+09:00');
  if(scope.to) q.append('occurred_at','lt.'+nextDate(scope.to)+'T00:00:00+09:00');
  return q;
}
const filteredIds=scope=>scope.search||scope.ulp?assets.filter(k=>(!scope.ulp||scope.ulp===k.ulp)&&bySearch(k,scope.search)).map(k=>String(k.id)):null;
async function rows(scope,status,offset,limit) {
  const ids=filteredIds(scope);
  if(ids?.length===0)return {items:[],total:0};
  const q=query(scope,status);
  q.set('select','*');q.set('order','occurred_at.desc,id.desc');q.set('offset',offset);q.set('limit',limit);
  if(ids)q.set('keypoint_id','in.('+ids.join(',')+')');
  const response=await api('incidents?'+q,{headers:{Prefer:'count=exact'}});
  return {items:await response.json(),total:Number(response.headers.get('content-range')?.split('/').at(-1)||0)};
}
async function count(scope,status) {
  const q=query(scope,status);q.set('select','id');q.set('limit','1');
  const res=await api('incidents?'+q,{method:'HEAD',headers:{Prefer:'count=exact'}});
  return Number(res.headers.get('content-range')?.split('/').at(-1)||0);
}
async function loadDashboard(id){
  const days=dashboardPeriod();
  $('dashboard-period').textContent='30 hari terakhir · '+days[0]+' – '+days.at(-1)+' · WIT';
  $('dashboard-charts').replaceChildren();
  message('dashboard-message','Memuat dashboard…');
  try{
    const records=[];
    for(let offset=0;;offset+=500){
      const {items,total}=await rows({from:days[0],to:days.at(-1)},'all',offset,500);
      if(id!==generation)return;
      records.push(...items);
      if(!items.length||offset+items.length>=total)break;
    }
    paintDashboard($('dashboard-charts'),summarizeDashboard(days,records,keyMap),day=>{
      filters.elements.search.value=filters.elements.ulp.value='';
      scoped={search:'',ulp:'',from:day,to:day};
      filters.elements.from.value=filters.elements.to.value=day;
      view='all';page=0;setNav();refresh();
    });
    message('dashboard-message');
  }catch(error){if(id===generation)message('dashboard-message','Dashboard gagal dimuat. '+error.message);}
}
async function refresh() {
  const id=++generation;
  message('message');
  await Promise.all([view==='dashboard'?loadDashboard(id):refreshList(id),refreshMetrics(id)]);
}
async function refreshList(id) {
  $('prev').disabled=$('next').disabled=true;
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
}
async function refreshMetrics(id) {
  const today=localInput().slice(0,10);
  const counts=await Promise.allSettled([count({from:today,to:today},'all'),count({},'open'),count({},'closed')]);
  if(id===generation)counts.forEach((n,i)=>{$(['today','open-count','closed-count'][i]).textContent=n.status==='fulfilled'?n.value:'—';});
}
function render(r) {
  const k=keyMap.get(String(r.keypoint_id));
  const simple=(value,detail)=>{const td=el('td',value);if(detail)td.append(el('small',detail));return td;};
  const row=el('tr'),status=el('td'),action=el('td');
  status.append(el('span',r.restored_at?'Sudah diatasi':'Belum diatasi','pill'+(r.restored_at?' good':'')));
  const button=el('button','Detail','secondary');button.onclick=()=>showDetail(r);action.append(button);
  row.append(simple(wit(r.occurred_at)),simple(k?.name||'Keypoint #'+r.keypoint_id,k&&k.ulp+' · '+(r.selected_feeder??k.feeder)),
    simple(displayOperation(r.operation)),simple(r.symptom,r.cause),simple(r.local_method,r.local_result),status,action);
  return row;
}
function setNav() {
  $('dashboard').hidden=view!=='dashboard';
  $('incident-list').hidden=view==='dashboard';
  if(view!=='dashboard')$('list-title').textContent=names[view];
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
const entryFields=incident.elements;
const sortedUnique=values=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,'id',{numeric:true}));
function feedersFor(asset) {
  const feeders=asset.feeder.split(/\s+\/\s+/).map(name=>name.trim()).filter(name=>name&&name!=='—');
  return feeders.length?feeders:['Penyulang belum tercatat'];
}
function setChoices(select,placeholder,options,disabled=false) {
  select.replaceChildren(new Option(placeholder,''),...options);
  select.disabled=disabled;
}
function updateFeeders() {
  const inUlp=assets.filter(asset=>asset.active&&asset.ulp===entryFields.ulp.value);
  const feeders=sortedUnique(inUlp.flatMap(feedersFor));
  setChoices(entryFields.feeder,entryFields.ulp.value?'Pilih penyulang':'Pilih ULP dahulu',
    feeders.map(name=>new Option(name,name)),!entryFields.ulp.value);
  updateKeypoints();
}
function updateKeypoints() {
  const feeder=entryFields.feeder.value;
  const matching=assets.filter(asset=>asset.active&&asset.ulp===entryFields.ulp.value&&feedersFor(asset).includes(feeder));
  setChoices(entryFields.keypoint,feeder?'Pilih keypoint':'Pilih penyulang dahulu',
    matching.map(asset=>new Option(asset.name,asset.id)),!feeder);
  showMeta();
}
function showMeta() {
  const k=keyMap.get(entryFields.keypoint.value);
  $('entry-brand').value=k?(k.brand||'Belum tercatat'):'';
  $('entry-media').value=k?(k.media||'Belum tercatat'):'';
}
let editingIncident;
function openEntry(record) {
  editingIncident=record;
  incident.reset();pendingId=record?.id??crypto.randomUUID();
  $('operator-field').hidden=!record&&!recorderReady;
  entryFields.operator_name.readOnly=!!record;
  entryFields.operator_name.disabled=!record&&!recorderReady;
  entryFields.operator_name.required=!record&&recorderReady;
  $('entry-title').textContent=record?'Edit kejadian':'Catat satu kejadian';
  $('entry-submit').textContent=record?'Simpan perubahan':'Simpan kejadian';
  const ulps=sortedUnique(assets.filter(asset=>asset.active).map(asset=>asset.ulp));
  setChoices(entryFields.ulp,'Pilih ULP',ulps.map(name=>new Option(name,name)));
  updateFeeders();
  entryFields.occurred.value=localInput(record?new Date(record.occurred_at):undefined);
  if(record) {
    const asset=keyMap.get(String(record.keypoint_id));
    if(asset?.active) {
      entryFields.ulp.value=asset.ulp;
      updateFeeders();
      const feeders=feedersFor(asset);
      entryFields.feeder.value=feeders.includes(record.selected_feeder)?record.selected_feeder:feeders[0];
      updateKeypoints();
      entryFields.keypoint.value=String(asset.id);
      showMeta();
    }
    entryFields.operation.value=record.operation==='Open dan Close'?'Open + Close':record.operation;
    for(const field of ['symptom','cause','local_method','local_result','operator_name','note']) {
      const value=record[field];
      entryFields[field].value=(field==='local_method'&&value==='Belum dilakukan'||field==='local_result'&&value==='Belum diketahui')?'':value??'';
    }
  }
  entryFields.local_method.onchange();
  message('entry-message');$('entry').showModal();entryFields.ulp.focus();
}
$('new').onclick=()=>openEntry();
entryFields.ulp.onchange=updateFeeders;
entryFields.feeder.onchange=updateKeypoints;
entryFields.keypoint.onchange=showMeta;
incident.elements.local_method.onchange=()=>{
  const off=!entryFields.local_method.value;
  incident.elements.local_result.disabled=off;
  if(off)entryFields.local_result.value='';
};
document.querySelectorAll('.dismiss').forEach(b=>b.onclick=()=>b.closest('dialog').close());
const requiredEntryFields=[
  ['ulp','Nama ULP'],['feeder','Nama penyulang'],['keypoint','Nama keypoint'],
  ['occurred','Waktu kejadian (WIT)'],['operation','Perintah SCADA'],['symptom','Gejala'],
  ['local_method','Kontrol lokal'],['local_result','Hasil kontrol lokal'],
];
const validationDialog=$('entry-validation');
let firstMissingField;
validationDialog.addEventListener('close',()=>{
  if(firstMissingField?.focus&&!firstMissingField.disabled)firstMissingField.focus();
});
incident.onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;
  const f=new FormData(incident);
  const fields=[...requiredEntryFields];
  if(entryFields.operator_name.required)fields.push(['operator_name','Petugas Catat']);
  const missing=fields.filter(([field])=>!f.get(field)?.trim());
  if(missing.length){
    const field=entryFields[missing[0][0]];
    firstMissingField=field.focus?field:field[0];
    $('entry-validation-fields').replaceChildren(...missing.map(([,name])=>el('li',name)));
    validationDialog.showModal();
    return;
  }
  const when=new Date(f.get('occurred')+':00+09:00');
  if(!Number.isFinite(when.getTime())||when.getTime()>Date.now()+120000){message('entry-message','Waktu kejadian (WIT) harus valid dan tidak boleh melebihi waktu sekarang.');return;}
  const k=keyMap.get(f.get('keypoint'));
  if(!k?.active){message('entry-message','Pilih keypoint aktif.');return;}
  const previous=editingIncident?.occurred_at;
  const occurredAt=previous&&f.get('occurred')===localInput(new Date(previous))?previous:when.toISOString();
  const record={id:pendingId,keypoint_id:k.id,occurred_at:occurredAt,operation:f.get('operation'),symptom:f.get('symptom'),
    selected_feeder:f.get('feeder'),operator_name:editingIncident?undefined:f.get('operator_name')?.trim(),cause:f.get('cause'),local_method:f.get('local_method'),local_result:f.get('local_result'),note:f.get('note').trim()};
  btn.disabled=true;message('entry-message');
  try{
    if(editingIncident) {
      const changed=await (await api('rpc/edit_dcc_incident',{method:'POST',body:JSON.stringify(record)})).json();
      if(!changed)throw new Error('Kejadian tidak ditemukan.');
    } else {
      try{await api('incidents',{method:'POST',body:JSON.stringify(record),headers:{Prefer:'return=minimal'}});}
      catch(err){if(err.code!=='23505')throw err;}
    }
    $('entry').close();page=0;await refresh();
    message('message',editingIncident?'Perubahan tersimpan.':'Kejadian tersimpan.');
  }catch(err){message('entry-message','Gagal simpan. '+err.message);}
  finally{btn.disabled=false;}
};
function showDetail(r) {
  const k=keyMap.get(String(r.keypoint_id));recoveryId=r.id;
  $('detail-title').textContent=k?.name||'Keypoint #'+r.keypoint_id;
  $('restore').reset();message('detail-message');
  $('restore').elements.method.value=r.local_method;
  $('restore').elements.result.value=r.local_result;
  $('restore-button').hidden=!!r.restored_at;
  $('restore-confirm-form').reset();
  message('restore-confirm-message');
  const data={'Waktu kejadian':wit(r.occurred_at),'ULP / Penyulang':k&&k.ulp+' / '+(r.selected_feeder??k.feeder),Perintah:displayOperation(r.operation),Gejala:r.symptom,Penyebab:r.cause,
    'Kontrol lokal':r.local_method+' · '+r.local_result,'Petugas Catat':r.operator_name,'Catatan operator':r.note,Status:r.restored_at?'Sudah diatasi pada '+wit(r.restored_at):'Belum diatasi',
    'Hasil uji SCADA':r.resolution};
  $('detail-data').replaceChildren(...Object.entries(data).flatMap(([k,v])=>[el('dt',k),el('dd',v||'—')]));
  $('edit-incident').onclick=()=>{ $('detail').close();openEntry(r); };
  $('detail').showModal();
}
$('restore-button').onclick=()=>$('restore-confirm').showModal();
$('restore').onsubmit=e=>e.preventDefault();
$('restore-confirm-form').onsubmit=async e=>{
  e.preventDefault();
  const btn=e.submitter;
  const note=e.currentTarget.elements.resolution.value.trim();
  if(!note){message('restore-confirm-message','Isi hasil uji SCADA terlebih dahulu.');return;}
  btn.disabled=true;
  message('restore-confirm-message');
  try{
    const changed=await (await api('rpc/mark_scada_restored',{method:'POST',body:JSON.stringify({incident_id:recoveryId,recovery_note:note})})).json();
    if(!changed)throw new Error('Status tidak berubah. Tutup detail dan muat ulang daftar.');
    $('restore-confirm').close();
    $('detail').close();
    await refresh();
  }catch(err){message('restore-confirm-message',err.message);}
  finally{btn.disabled=false;}
};
$('reload').onclick=$('dashboard-reload').onclick=refresh;
$('export').onclick=async()=>{
  $('export').disabled=true;
  try{
    const scope={...scoped},state=view;
    const lines=[['Waktu WIT','ULP','Penyulang','Keypoint','Perintah','Gejala','Penyebab','Metode lokal','Hasil lokal','Status','Pulih WIT','Hasil uji','Petugas Catat','Catatan']];
    for(let offset=0;;offset+=500){
      const {items,total}=await rows(scope,state,offset,500);
      for(const r of items){
        const k=keyMap.get(String(r.keypoint_id));
        lines.push([wit(r.occurred_at),k?.ulp,r.selected_feeder??k?.feeder,k?.name,displayOperation(r.operation),r.symptom,r.cause,r.local_method,r.local_result,
          r.restored_at?'Sudah diatasi':'Belum diatasi',r.restored_at?wit(r.restored_at):'',r.resolution,r.operator_name,r.note]);
      }
      if(offset+items.length>=total||!items.length)break;
    }
    const {downloadWorkbook}=await import('./xlsx-export.js');
    await downloadWorkbook(lines,'kejadian-keypoint-'+localInput().slice(0,10)+'.xlsx');
  }catch(err){message('message',err.message);}
  finally{$('export').disabled=false;}
};
async function boot() {
  $('new').disabled=true;
  try {
    await start();
  } catch(err) {
    $('empty').hidden=false;
    message('empty',err.message);
    message('dashboard-message',err.message);
  }
}
boot();
