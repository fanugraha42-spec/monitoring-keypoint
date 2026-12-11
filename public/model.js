export const zone = 'Asia/Jayapura';
export const ident = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function localInput(d=new Date()) {
  const p = Object.fromEntries(ident.formatToParts(d).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
export const wit = d => new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(d))+' WIT';
export function csv(value) {
  let s = String(value ?? '');
  if (/^\s*[=+\-@\t\r\n]/.test(s)) s = "'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
export function nextDate(day) {
  const d=new Date(day+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+1);
  return d.toISOString().slice(0,10);
}
export const bySearch = (row,q) => [row.name,row.ulp,row.feeder].join(' ').toLowerCase().includes(q.trim().toLowerCase());
