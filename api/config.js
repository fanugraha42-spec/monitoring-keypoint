export default function handler(_req, res) {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || '') &&
    key?.startsWith('sb_publishable_');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(configured ? { url, key } : { configured: false });
}
