// Importa los cobros de Cortly (LRB Studio) como ingresos en Sobres.
// - Lo llama pg_cron cada 15 min con el header x-sync-secret (sincroniza a todos).
// - Token de Cortly, URL y sync_secret viven en Vault (función cortly_sync_config).
// - Lo puede llamar la app con la sesión del usuario ("Sincronizar ahora").
// Es idempotente: cada pago de Cortly entra una sola vez (origen='cortly', origen_ref=id del pago).
import { createClient } from 'npm:@supabase/supabase-js@2';

const TZ = 'America/Argentina/Buenos_Aires';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-sync-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta la variable ${name}`);
  return v;
}
function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) { try { const k = JSON.parse(keys).default; if (k) return k; } catch { /* sigue */ } }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}
function iguales(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function fechaHoraAR(iso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

type Pago = {
  id: string; sale_id: string; kind: 'payment' | 'reversal'; reverses_payment_id: string | null;
  amount: number; tip_amount: number; method_name: string | null; method_type: string | null;
  paid_at: string; created_at: string; client_name: string | null; sale_kind: string;
};

// deno-lint-ignore no-explicit-any
async function sincronizarUsuario(admin: any, cfg: any, sec: Record<string, string>) {
  const cortlyUrl = sec.cortly_url;
  const cortlyKey = sec.cortly_publishable_key;
  const token = sec.cortly_export_token;
  let desde: string = cfg.ultimo_pago_at ?? cfg.desde ?? '1970-01-01T00:00:00Z';
  let importados = 0, anulados = 0;

  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const r = await fetch(`${cortlyUrl}/rest/v1/rpc/sobres_pagos`, {
      method: 'POST',
      headers: { apikey: cortlyKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_desde: desde, p_limite: 500 }),
    });
    if (!r.ok) throw new Error(`Cortly respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const pagos: Pago[] = await r.json();
    if (pagos.length === 0) break;

    const filas = [];
    for (const p of pagos) {
      if (p.sale_kind === 'opening_balance') continue;
      if (p.kind === 'reversal') {
        // Una devolución anula el ingreso original en el historial.
        const { data } = await admin.from('movimientos')
          .update({ anulado_at: new Date().toISOString(), anulado_motivo: 'Devolución/anulación en Cortly' })
          .eq('user_id', cfg.user_id).eq('origen', 'cortly').eq('origen_ref', p.reverses_payment_id)
          .is('anulado_at', null).select('id');
        anulados += data?.length ?? 0;
        continue;
      }
      const { fecha, hora } = fechaHoraAR(p.paid_at);
      const efectivo = p.method_type === 'cash';
      const monto = Number(p.amount) + Number(p.tip_amount || 0);
      filas.push({
        user_id: cfg.user_id,
        tipo: 'ingreso',
        fecha, hora, monto,
        cuenta_id: (efectivo ? cfg.cuenta_efectivo_id : cfg.cuenta_digital_id) ?? cfg.cuenta_efectivo_id ?? cfg.cuenta_digital_id,
        categoria_id: cfg.categoria_id,
        descripcion: p.client_name ? `Corte · ${p.client_name}` : 'Corte',
        metodo: p.method_name,
        origen: 'cortly',
        origen_ref: p.id,
        datos: { cortly_sale_id: p.sale_id, propina: Number(p.tip_amount || 0), metodo_tipo: p.method_type },
      });
    }
    if (filas.length) {
      const { error, count } = await admin.from('movimientos')
        .upsert(filas, { onConflict: 'user_id,origen,origen_ref', ignoreDuplicates: true, count: 'exact' });
      if (error) throw new Error(error.message);
      importados += count ?? filas.length;
    }
    desde = pagos[pagos.length - 1].created_at;
    await admin.from('cortly_sync').update({ ultimo_pago_at: desde }).eq('user_id', cfg.user_id);
    if (pagos.length < 500) break;
  }
  return { importados, anulados };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const admin = createClient(env('SUPABASE_URL'), secretKey(), { auth: { persistSession: false } });

    // Secretos guardados en Vault (los lee solo service_role).
    const { data: sec, error: secErr } = await admin.rpc('cortly_sync_config');
    if (secErr || !sec) throw new Error('No pude leer la configuración: ' + (secErr?.message ?? 'vacía'));

    let soloUsuario: string | null = null;
    const syncSecret = req.headers.get('x-sync-secret');
    if (!(syncSecret && iguales(syncSecret, sec.sync_secret))) {
      const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data, error } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
      if (error || !data?.user) return json({ error: 'No autorizado' }, 401);
      soloUsuario = data.user.id;
    }

    let q = admin.from('cortly_sync').select('*').eq('activo', true);
    if (soloUsuario) q = q.eq('user_id', soloUsuario);
    const { data: cfgs, error } = await q;
    if (error) throw new Error(error.message);

    const resultados = [];
    for (const cfg of cfgs ?? []) {
      try {
        const r = await sincronizarUsuario(admin, cfg, sec);
        await admin.from('cortly_sync').update({ ultima_corrida_at: new Date().toISOString(), ultimo_error: null }).eq('user_id', cfg.user_id);
        resultados.push({ ok: true, ...r });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await admin.from('cortly_sync').update({ ultima_corrida_at: new Date().toISOString(), ultimo_error: msg }).eq('user_id', cfg.user_id);
        resultados.push({ ok: false, error: msg });
      }
    }
    return json({ resultados });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
