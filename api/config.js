import { inventoryBrand } from '../lib/keypoint-brands.js';

const routes = {
  keypoints: ['GET'],
  incidents: ['GET', 'HEAD', 'POST'],
  'rpc/edit_dcc_incident': ['POST'],
  'rpc/record_local_control': ['POST'],
  'rpc/mark_scada_restored': ['POST'],
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const filters = {
  keypoints: new Set(['select', 'order', 'limit', 'offset']),
  incidents: new Set(['select', 'order', 'limit', 'offset', 'occurred_at', 'restored_at', 'keypoint_id']),
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || '') && key?.startsWith('sb_publishable_');
  const query = new URL(req.url, 'http://internal').searchParams;
  const path = query.get('resource');
  if (!path && req.method === 'GET') return res.status(200).json({ configured: !!configured });
  if (!configured) return res.status(503).json({ message: 'Konfigurasi Supabase belum lengkap.' });
  if (path === 'recorder' && req.method === 'GET') {
    try {
      const supports = async functionName => {
        const result = await fetch(url + '/rest/v1/rpc/' + functionName,{headers:{apikey:key},signal:AbortSignal.timeout(5000)});
        return result.ok && await result.json() === true;
      };
      const [recorder,controls]=await Promise.allSettled([supports('dcc_recorder_enabled'),supports('dcc_other_control_enabled')]);
      return res.status(200).json({enabled:recorder.value===true,otherControl:controls.value===true});
    } catch {
      return res.status(200).json({enabled:false});
    }
  }
  if (!Object.hasOwn(routes, path) || !routes[path].includes(req.method)) return res.status(405).json({ message: 'Operasi tidak tersedia.' });
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  let endpoint = path, method = req.method, body;
  if (method === 'POST') {
    if (req.headers.origin !== 'https://' + req.headers.host) return res.status(403).json({ message: 'Asal permintaan tidak valid.' });
    const value = req.body;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return res.status(400).json({ message: 'Isian tidak valid.' });
    if (path === 'incidents' || path === 'rpc/edit_dcc_incident') {
      if (!uuid.test(value.id) || !Number.isSafeInteger(value.keypoint_id) || value.keypoint_id < 1 ||
          typeof value.occurred_at !== 'string' || !Number.isFinite(Date.parse(value.occurred_at)) ||
          Date.parse(value.occurred_at) > Date.now() + 120000) return res.status(400).json({ message: 'Keypoint atau waktu kejadian tidak valid.' });
      if (!['Open','Close','Open + Close','Kontrol Lain'].includes(value.operation)) return res.status(400).json({message:'Pilih perintah SCADA yang tersedia.'});
      if (!['Tombol panel','Tuas PMT','Stik','Lainnya'].includes(value.local_method) ||
          !['Berhasil','Gagal'].includes(value.local_result)) return res.status(400).json({message:'Isi Kontrol lokal dan Hasil kontrol lokal.'});
      endpoint = path === 'incidents' ? 'rpc/create_dcc_incident' : path;
      const fields = ['id','keypoint_id','occurred_at','operation','symptom','cause','local_method','local_result','note','selected_feeder'];
      if (path === 'incidents') fields.push('operator_name');
      body = JSON.stringify({ entry: Object.fromEntries(fields.map(f => [f,value[f]])) });
    } else {
      if (!uuid.test(value.incident_id)) return res.status(400).json({ message: 'ID kejadian tidak valid.' });
      endpoint = path === 'rpc/mark_scada_restored' ? 'rpc/restore_dcc_incident' : 'rpc/update_dcc_local_control';
      body = JSON.stringify(path === 'rpc/mark_scada_restored'
        ? {incident_id:value.incident_id,recovery_note:value.recovery_note}
        : {incident_id:value.incident_id,method:value.method,result:value.result});
    }
  } else {
    const q = new URLSearchParams([...query].filter(([k]) => filters[path].has(k)));
    // Avoid returning old account UUIDs and restrict query projection.
    q.set('select', path === 'incidents'
      ? 'id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note,operator_name,selected_feeder,restored_at,resolution'
      : 'id,name,ulp,feeder,media,active');
    q.set('limit', String(Math.max(1, Math.min(500, Number(q.get('limit')) || 20))));
    headers.Prefer = 'count=exact';
    endpoint += '?' + q;
  }
  try {
    const result = await fetch(url + '/rest/v1/' + endpoint, {method,headers,body,signal:AbortSignal.timeout(10000)});
    if (!result.ok) {
      const error = await result.json().catch(() => ({}));
      if (error.code === 'PGRST202' && path === 'rpc/edit_dcc_incident') return res.status(503).json({message:'Migrasi edit kejadian belum aktif di Supabase.'});
      if (error.code === 'P0001' && (path === 'rpc/edit_dcc_incident' || path === 'incidents')) return res.status(400).json({message:error.message});
      if (error.code === '23505') return res.status(409).json({code:error.code,message:'Kejadian sudah tersimpan.'});
      return res.status(result.status < 500 ? 400 : 502).json({message:'Operasi database gagal. Periksa isian dan pastikan migrasi akses publik sudah dijalankan.'});
    }
    const count = result.headers.get('content-range');
    if (count) res.setHeader('Content-Range', count);
    if (method === 'HEAD' || result.status === 204) return res.status(result.status).end();
    if (path === 'keypoints') {
      const records = await result.json();
      return res.status(result.status).json(records.map(asset => ({ ...asset, brand: inventoryBrand(asset) })));
    }
    res.setHeader('Content-Type', 'application/json');
    return res.status(result.status).send(await result.text());
  } catch {
    return res.status(502).json({message:'Supabase belum dapat dijangkau. Coba lagi.'});
  }
}
