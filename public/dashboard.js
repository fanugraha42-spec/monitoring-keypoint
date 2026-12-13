import { localInput } from './model.js';

const dayMs = 86400000;
const dateLabel = new Intl.DateTimeFormat('id-ID', { day:'numeric', month:'short', timeZone:'UTC' });
const colors = ['#056a7c','#9c5129','#5760a2','#368062','#9c3b66','#526475','#796225','#286f9f','#664c45'];
const assetType = (name = '') => {
  if (/^LBS\b.*\b3\s*[- ]?\s*WAYS?\b/i.test(name)) return 'LBS 3 Way';
  return name.match(/^(LBS|RECLOSER|PMCB|PMFI|GH|UPS)\b/i)?.[0].toUpperCase() || 'Lainnya';
};
const tag=(type,text,className)=>{
  const node=document.createElement(type);
  if(text!=null)node.textContent=text;
  if(className)node.className=className;
  return node;
};

export function dashboardPeriod(now=new Date()) {
  const end=Date.parse(localInput(now).slice(0,10)+'T00:00:00Z');
  return Array.from({length:30},(_,index)=>new Date(end-(29-index)*dayMs).toISOString().slice(0,10));
}
export function summarizeDashboard(days, incidents, assets) {
  const daily=new Map(days.map(day=>[day,0]));
  const type=new Map(), media=new Map(), operation=new Map(), keypoints=new Map();
  const add=(map,key)=>map.set(key,(map.get(key)||0)+1);
  for(const row of incidents){
    const happened=new Date(row.occurred_at);
    if(!Number.isFinite(+happened))continue;
    const day=localInput(happened).slice(0,10);
    if(!daily.has(day))continue;
    const asset=assets.get(String(row.keypoint_id));
    add(daily,day);
    add(type,assetType(asset?.name));
    add(media,asset?.media||'Belum diketahui');
    add(operation,row.operation==='Open dan Close'?'Open + Close':row.operation||'Belum tercatat');
    add(keypoints,String(row.keypoint_id));
  }
  const sorted=map=>[...map].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'id'));
  return {daily:[...daily],type:sorted(type),media:sorted(media),operation:sorted(operation),
    top:sorted(keypoints).slice(0,5).map(([id,n])=>{
      const asset=assets.get(id);
      return [asset?asset.name+' · '+asset.ulp:'Keypoint #'+id,n];
    })};
}
function canvas(chart,width,height,label) {
  const node=tag('canvas');node.width=width*2;node.height=height*2;
  node.setAttribute('role','img');node.setAttribute('aria-label',label);
  chart.append(node);const ctx=node.getContext('2d');ctx.scale(2,2);return ctx;
}
function trend(chart,daily){
  const ctx=canvas(chart,600,205,'Tren jumlah kejadian per hari. Angka per tanggal tersedia pada kalender.');
  const peak=Math.max(1,...daily.map(([,n])=>n));
  const ticks=[...new Set([0,Math.round(peak/2),peak])];
  ctx.font='12px system-ui';ctx.fillStyle='#456372';
  for(const tick of ticks){
    const y=170-148*tick/peak;
    ctx.fillText(String(tick),3,y+4);ctx.beginPath();ctx.strokeStyle='#d9e6eb';ctx.moveTo(28,y);ctx.lineTo(588,y);ctx.stroke();
  }
  const points=daily.map(([,count],i)=>[28+i*560/29,170-count*148/peak]);
  ctx.beginPath();ctx.moveTo(...points[0]);for(const point of points.slice(1))ctx.lineTo(...point);
  ctx.strokeStyle=colors[0];ctx.lineWidth=3;ctx.lineJoin='round';ctx.stroke();
  ctx.fillStyle=colors[0];for(const [x,y] of points){ctx.beginPath();ctx.arc(x,y,2.4,0,Math.PI*2);ctx.fill();}
  ctx.fillStyle='#456372';
  [0,7,14,21,29].forEach(i=>{ctx.textAlign=i===0?'left':i===29?'right':'center';ctx.fillText(dateLabel.format(new Date(daily[i][0])),points[i][0],193);});
}
function pie(chart,groups){
  const total=groups.reduce((sum,[,n])=>sum+n,0);
  const ctx=canvas(chart,160,160,'Diagram pie jenis keypoint. Rincian tersedia di legenda.');
  let start=-Math.PI/2;
  groups.forEach(([,count],i)=>{
    const end=start+count/total*2*Math.PI;
    ctx.beginPath();ctx.moveTo(80,80);ctx.arc(80,80,75,start,end);ctx.closePath();ctx.fillStyle=colors[i];ctx.fill();
    start=end;
  });
  const list=tag('ul',null,'dash-legend');
  groups.forEach(([name,count],i)=>{
    const li=tag('li');const dot=tag('span',null,'dash-dot');dot.style.backgroundColor=colors[i];
    li.append(dot,tag('span',name),tag('strong',count+' · '+Math.round(count/total*100)+'%'));list.append(li);
  });
  chart.append(list);
}
function bars(chart,groups){
  const max=Math.max(...groups.map(([,count])=>count));
  for(const [name,count] of groups){
    const row=tag('div',null,'dash-bar');const meter=tag('meter');meter.max=max;meter.value=count;meter.setAttribute('aria-label',name);
    row.append(tag('span',name),tag('strong',count),meter);chart.append(row);
  }
}
function calendar(chart,daily,onDay){
  const grid=tag('div',null,'dash-calendar');
  for(const label of ['Sen','Sel','Rab','Kam','Jum','Sab','Min'])grid.append(tag('span',label,'dash-weekday'));
  const offset=(new Date(daily[0][0]).getUTCDay()+6)%7;
  const peak=Math.max(1,...daily.map(([,n])=>n));
  for(let i=0;i<offset;i++)grid.append(tag('span'));
  for(const [day,count] of daily){
    const label=dateLabel.format(new Date(day));
    const level=count?Math.ceil(4*count/peak):0;
    const cell=tag('button',null,'dash-day level-'+level);
    cell.type='button';cell.title=label+' · '+count+' kejadian';cell.setAttribute('aria-label',cell.title);
    cell.append(tag('span',label),tag('strong',count));cell.onclick=()=>onDay(day);
    grid.append(cell);
  }
  chart.append(grid);
}
export function paintDashboard(container,summary,onDay){
  const charts=[
    ['Tren kegagalan harian','dash-wide',summary.daily,trend],
    ['Kalender kejadian','dash-wide',summary.daily,(node,data)=>calendar(node,data,onDay)],
    ['Komposisi jenis keypoint','dash-pie',summary.type,pie],
    ['Media komunikasi','',summary.media,bars],
    ['Perintah SCADA','',summary.operation,bars],
    ['5 keypoint paling sering gagal','',summary.top,bars],
  ];
  container.replaceChildren(...charts.map(([title,style,data,draw])=>{
    const card=tag('section',null,'dash-card '+style);const chart=tag('div',null,'dash-plot');
    card.append(tag('h3',title),chart);
    if(data.length)draw(chart,data);else chart.append(tag('p','Belum ada kejadian pada periode ini.','muted'));
    return card;
  }));
}
