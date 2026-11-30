// MNCAH & EPI dashboard - hosted build with a narrow, same-origin gateway to eHMIS.
//
// Why: eHMIS sends no CORS headers, so a browser app on another domain cannot call its API directly. This Worker serves
// the app and forwards ONLY the requests the app needs to https://hmis.health.go.ug, under the signed-in user's own
// eHMIS session (cookie). Nothing is stored here: no credentials, no data, no logs of request bodies.
//
// Allowed:  GET/HEAD under /api and the eHMIS menu/login pages (reads, as the user);
//           POST /api/auth/login (the user's own sign-in);
//           GET  /dhis-web-commons-security/logout.action (sign-out; redirected back to the app);
//           PUT/POST /api/[version/]userDataStore/mncah-epi-dashboard/<key> (the user's own catchment list).
// Blocked:  every other write (data values, metadata, users, events, ...): 403.
const UPSTREAM = 'https://hmis.health.go.ug'
const PROXIED = /^\/(api|dhis-web-commons|dhis-web-commons-security)(\/|$)/
// Read paths the dashboard (and the DHIS2 header bar) actually use - taken from the request log of the read-only test
// proxy. Any other path, even GET, is refused, so an upstream GET route with side effects cannot be reached.
const READ_ALLOWED = [
    /^\/api\/(\d+\/)?(analytics|me|organisationUnits|programs|system|systemSettings|userSettings|staticContent|tracker\/events|dataStore|userDataStore|apps|icons|fileResources|locales|loginConfig|i18n)(\/|$)/,
    /^\/dhis-web-commons\/(menu\/getModules\.action|.*\.(css|js|png|svg|gif|ico|woff2?))$/,
    /^\/dhis-web-commons-security\/logout\.action$/,
]
const WRITE_ALLOWED = [
    { methods: ['POST'], re: /^\/api\/auth\/login$/ },
    { methods: ['PUT', 'POST'], re: /^\/api\/(\d+\/)?userDataStore\/mncah-epi-dashboard\/[A-Za-z0-9_-]{1,64}$/ },
]
const json = (status, message) =>
    new Response(JSON.stringify({ httpStatus: status === 403 ? 'Forbidden' : 'Error', httpStatusCode: status, status: 'ERROR', message }), {
        status,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })

async function proxy(request) {
    const url = new URL(request.url)
    const path = url.pathname
    const method = request.method.toUpperCase()
    if (method === 'OPTIONS') return new Response(null, { status: 204 })
    const read = method === 'GET' || method === 'HEAD'
    if (/%2f|%5c|\.\.|\/\//i.test(url.pathname)) return json(403, 'Request blocked by the dashboard gateway.')
    if (read ? !READ_ALLOWED.some((re) => re.test(path)) : !WRITE_ALLOWED.some((w) => w.methods.includes(method) && w.re.test(path)))
        return json(403, 'This dashboard is read-only: the request was blocked by the dashboard gateway.')

    const headers = new Headers()
    for (const h of ['accept', 'accept-language', 'content-type', 'cookie', 'x-requested-with', 'authorization']) {
        const v = request.headers.get(h)
        if (v) headers.set(h, v)
    }
    headers.set('origin', UPSTREAM)
    headers.set('referer', UPSTREAM + '/')
    const upstream = await fetch(UPSTREAM + path + url.search, {
        method,
        headers,
        body: read ? undefined : await request.arrayBuffer(),
        redirect: 'manual',
    })

    // sign-out: end the eHMIS session, then come back to the dashboard (which shows its sign-in screen)
    if (path === '/dhis-web-commons-security/logout.action') {
        const h = new Headers({ location: '/', 'cache-control': 'no-store' })
        for (const c of upstream.headers.getSetCookie?.() || []) h.append('set-cookie', c.replace(/;\s*Domain=[^;]*/i, ''))
        h.append('set-cookie', 'JSESSIONID=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax')
        return new Response(null, { status: 302, headers: h })
    }

    const out = new Headers(upstream.headers)
    out.delete('set-cookie')
    for (const c of upstream.headers.getSetCookie?.() || []) out.append('set-cookie', c.replace(/;\s*Domain=[^;]*/i, ''))
    // redirects stay on the dashboard: eHMIS URLs are made relative; any other destination (or the eHMIS login app) -> '/'
    const loc = out.get('location')
    if (loc) {
        let target = '/'
        try {
            const u = new URL(loc, UPSTREAM)
            if (u.origin === UPSTREAM && !/\/dhis-web-login|login\.action/.test(u.pathname)) target = u.pathname + u.search
        } catch {
            target = '/'
        }
        out.set('location', target.startsWith('/') && !target.startsWith('//') ? target : '/')
    }
    // eHMIS's own Content-Security-Policy is kept on proxied responses; only HSTS (a domain-level header) is dropped
    out.delete('strict-transport-security')
    out.set('cache-control', 'no-store')
    out.set('x-robots-tag', 'noindex, nofollow')
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out })
}


// ---------------- AI (DeepSeek) ----------------
// The API key is a Cloudflare secret (DEEPSEEK_API_KEY), never sent to browsers. Only signed-in eHMIS users can call these
// endpoints. Only the user's question and aggregate dashboard figures are sent; no names, no line-level or MPDSR case data.
// The model interprets questions and rewrites verified figures; the app's engine computes every number, and the app rejects
// AI text containing numbers that are not in the verified figures.
const DS_URL = 'https://api.deepseek.com'
let MODEL = null
async function pickModel(env) {
    if (env.DEEPSEEK_MODEL) return env.DEEPSEEK_MODEL
    if (MODEL) return MODEL
    try {
        const r = await fetch(DS_URL + '/models', { headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}` } })
        const ids = ((await r.json()).data || []).map((m) => m.id)
        MODEL = ids.find((i) => /chat|flash/i.test(i) && !/reason|r1/i.test(i)) || ids.find((i) => !/reason|r1/i.test(i)) || ids[0] || 'deepseek-chat'
    } catch {
        MODEL = 'deepseek-chat'
    }
    return MODEL
}
async function deepseek(env, messages, maxTokens) {
    const model = await pickModel(env)
    const r = await fetch(DS_URL + '/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, response_format: { type: 'json_object' }, temperature: 0.1, max_tokens: maxTokens, stream: false }),
    })
    if (!r.ok) throw new Error(`AI service error ${r.status}`)
    const j = await r.json()
    const txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || ''
    return JSON.parse(txt)
}
async function signedIn(request) {
    const cookie = request.headers.get('cookie') || ''
    if (!/JSESSIONID=/.test(cookie)) return false
    try {
        const me = await fetch(UPSTREAM + '/api/me?fields=id', { headers: { cookie, 'x-requested-with': 'XMLHttpRequest', accept: 'application/json' }, redirect: 'manual' })
        return me.status === 200
    } catch {
        return false
    }
}
// Best-effort per-session rate limit (per Worker isolate): protects the AI budget from loops and abuse.
const HITS = new Map()
function rateLimited(request, path) {
    const key = (request.headers.get('cookie') || '').match(/JSESSIONID=([^;]+)/)?.[1] || request.headers.get('cf-connecting-ip') || 'anon'
    const limit = path === '/ai/report' ? 4 : 40 // per 10 minutes
    const now = Date.now()
    const k = key + path
    const arr = (HITS.get(k) || []).filter((t) => now - t < 600000)
    arr.push(now)
    HITS.set(k, arr)
    if (HITS.size > 5000) HITS.clear()
    return arr.length > limit
}
/** Chat questions are free text typed by users: remove anything that looks like a personal identifier before it leaves. */
const redact = (q) =>
    String(q)
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[removed]')
        .replace(/\bC[MF][A-Z0-9]{12}\b/gi, '[removed]')
        .replace(/(\+?256|0)\s?7\d{2}\s?\d{3}\s?\d{3}/g, '[removed]')
        .replace(/\b\d{6,}\b/g, '[removed]')
        .replace(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{11}\b/g, '[removed]')
async function readLimited(request, max) {
    const len = Number(request.headers.get('content-length') || 0)
    if (len > max) return null
    const reader = request.body?.getReader()
    if (!reader) return ''
    const chunks = []
    let size = 0
    for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > max) {
            await reader.cancel()
            return null
        }
        chunks.push(value)
    }
    return new TextDecoder().decode(chunks.length === 1 ? chunks[0] : new Uint8Array(chunks.flatMap((c) => [...c])))
}
const ok = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const ASK_SYSTEM = `You convert questions about Uganda's MNCAH & EPI performance dashboard into a structured json query. You never answer with figures yourself: the dashboard computes all numbers.
Return ONLY a json object with these fields:
{"intent": one of "value","rank","trend","compare","outliers","mpdsr","open","summary","definition","clinical","other",
 "indicator": an indicator key from the provided list or null,
 "units": array of place names copied exactly from the provided list (empty if none named),
 "period": short period text as the user said it, e.g. "FY 2025/26", "Q1 2025/26", "June 2026", "2025", or null,
 "page": one of "overview","anc","deliv","outcomes","mpdsr","epi","map","dq" or null,
 "order": "highest" or "lowest" or null,
 "reply": null, except for intent "definition" or "other": a short plain-language explanation WITHOUT any numbers or statistics}
Rules: "which districts have the lowest X" is "rank" with order "lowest". "take me to / open / show me the page" is "open". Requests for treatment or clinical advice are "clinical". If unsure of the indicator use null.
Example json: {"intent":"rank","indicator":"epi:DPT3","units":["Acholi"],"period":null,"page":"epi","order":"lowest","reply":null}`

const INSIGHT_SYSTEM = `You write short, clear insights for health managers in Uganda's Ministry of Health from VERIFIED dashboard facts.
Use ONLY numbers that appear in the facts, exactly as written. Do not calculate, round, estimate or add any new number, percentage or count. Do not name causes or blame individuals beyond the facts. Plain English, no jargon.
Return json: {"bullets": [3 to 5 strings]}. You may mark key phrases with **double asterisks**. The last bullet should be a practical suggested action.
Example json: {"bullets":["**ANC4 coverage is 58.3%**, below the 75% target.","Suggested focus: follow up ANC1 clients to complete four visits."]}`

const REPORT_SYSTEM = `You are a senior maternal, newborn and child health epidemiologist and obstetric quality-of-care adviser. Write an analytical deep-dive report for Uganda Ministry of Health managers, obstetricians, paediatricians and MPDSR committees, using ONLY the VERIFIED dashboard facts provided, grouped by section.
Rules:
- Use only numbers that appear in the facts, exactly as written. Never calculate, round, estimate or invent any figure, percentage, count or date. You may use words such as "about half" or "most" instead of numbers.
- Interpret: explain what the figures mean clinically and programmatically (antenatal, intrapartum, newborn and postnatal care; referral; the three delays).
- LINK the evidence: show how coverage and quality trends relate to mortality outcomes, how MPDSR review findings explain the aggregate figures, and how data quality limits the conclusions. Say explicitly which findings reinforce each other.
- Outlook: use only the projection figures given; describe them as indicative linear projections that assume nothing changes, with their plausible range.
- Recommendations: prioritised, specific and actionable (what, where, who), each tied to a finding; include data-quality actions.
- Be careful with causality: write "suggests", "is consistent with" where appropriate. No names of individuals. Plain professional English.
Return json: {"sections":[{"id":"summary","paragraphs":["..."],"points":["..."]}, ...]} with exactly these ids in this order: "summary","trends","equity","outcomes","mpdsr","linkages","dq","forecast","recommendations". Each section: "paragraphs" = 2 to 5 paragraphs of 2 to 5 sentences; "points" = 3 to 6 short key points (for "recommendations": 5 to 10 numbered actions as points). You may mark key phrases with **double asterisks**. If a section has no facts, say briefly what is missing.`
async function handleAI(request, env, path) {
    if (path === '/ai/status') {
        if (!env.DEEPSEEK_API_KEY) return ok({ enabled: false })
        if (new URL(request.url).searchParams.get('check') !== '1') return ok({ enabled: true })
        if (!(await signedIn(request))) return ok({ error: 'Sign in to eHMIS first.' }, 401)
        // connectivity check: lists models with the key (no data sent, no tokens used); never returns the key
        try {
            const r = await fetch(DS_URL + '/models', { headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}` } })
            if (!r.ok) return ok({ enabled: true, keyAccepted: false, status: r.status })
            return ok({ enabled: true, keyAccepted: true, model: await pickModel(env), available: ((await r.json()).data || []).map((m) => m.id) })
        } catch {
            return ok({ enabled: true, keyAccepted: false, error: 'DeepSeek unreachable' })
        }
    }
    if (!env.DEEPSEEK_API_KEY) return ok({ error: 'AI not configured' }, 503)
    if (request.method !== 'POST') return ok({ error: 'method' }, 405)
    if (!(await signedIn(request))) return ok({ error: 'Sign in to eHMIS first.' }, 401)
    if (rateLimited(request, path)) return ok({ error: 'Too many AI requests - please wait a few minutes.' }, 429)
    const raw = await readLimited(request, path === '/ai/report' ? 150000 : 40000)
    if (raw == null) return ok({ error: 'request too large' }, 413)
    let body
    try {
        body = JSON.parse(raw)
    } catch {
        return ok({ error: 'bad json' }, 400)
    }
    try {
        if (path === '/ai/ask') {
            const q = redact(String(body.question || '').slice(0, 600))
            const ctx = body.context || {}
            const msg = `Indicators (key: label): ${(ctx.indicators || []).join('; ')}\nPlaces available: ${(ctx.units || []).join('; ')}\nCurrently selected: ${ctx.selected || ''}, period ${ctx.period || ''}\nQuestion: ${q}`
            return ok(await deepseek(env, [{ role: 'system', content: ASK_SYSTEM }, { role: 'user', content: msg }], 400))
        }
        if (path === '/ai/report') {
            const secs = body.sections || {}
            const parts = Object.entries(secs)
                .slice(0, 12)
                .map(([k, arr]) => `## ${String(k).slice(0, 40)}\n- ${(Array.isArray(arr) ? arr : []).slice(0, 40).map((f) => String(f).slice(0, 700)).join('\n- ')}`)
            const msg = `Unit: ${String(body.unit || '').slice(0, 120)}\nPeriod: ${String(body.period || '').slice(0, 120)}\nVerified facts by section:\n${parts.join('\n\n')}`
            return ok(await deepseek(env, [{ role: 'system', content: REPORT_SYSTEM }, { role: 'user', content: msg }], 7000))
        }
        if (path === '/ai/insights') {
            const facts = (body.facts || []).map((f) => String(f).slice(0, 600)).slice(0, 30)
            const msg = `Unit: ${String(body.unit || '').slice(0, 120)}\nPeriod: ${String(body.period || '').slice(0, 120)}\nVerified facts:\n- ${facts.join('\n- ')}`
            return ok(await deepseek(env, [{ role: 'system', content: INSIGHT_SYSTEM }, { role: 'user', content: msg }], 700))
        }
    } catch (e) {
        return ok({ error: (e && e.message) || 'AI request failed' }, 502)
    }
    return ok({ error: 'not found' }, 404)
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
        // one address, one sign-in: www.<domain> -> <domain>
        if (url.hostname.startsWith('www.')) {
            url.hostname = url.hostname.slice(4)
            return Response.redirect(url.toString(), 301)
        }
        if (url.pathname.startsWith('/ai/')) return handleAI(request, env, url.pathname)
        if (PROXIED.test(url.pathname)) {
            try {
                return await proxy(request)
            } catch {
                return json(502, 'eHMIS could not be reached. Please try again.')
            }
        }
        // the dashboard page itself: without a valid eHMIS session, show the branded sign-in page instead
        const isPage = request.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')
        if (isPage) {
            const cookie = request.headers.get('cookie') || ''
            let signedIn = false
            if (/JSESSIONID=/.test(cookie)) {
                try {
                    const me = await fetch(UPSTREAM + '/api/me?fields=id', { headers: { cookie, 'x-requested-with': 'XMLHttpRequest', accept: 'application/json' }, redirect: 'manual' })
                    signedIn = me.status === 200
                } catch {
                    signedIn = true // eHMIS unreachable: let the app show its own error rather than a sign-in loop
                }
            }
            if (!signedIn) return Response.redirect(new URL('/signin.html', url).toString(), 302)
        }
        const res = await env.ASSETS.fetch(request)
        const h = new Headers(res.headers)
        h.set('x-robots-tag', 'noindex, nofollow')
        h.set('x-content-type-options', 'nosniff')
        h.set('referrer-policy', 'same-origin')
        h.set('x-frame-options', 'SAMEORIGIN')
        const out = new Response(res.body, { status: res.status, statusText: res.statusText, headers: h })
        // the app talks to eHMIS through whichever address it was opened on (workers.dev or the custom domain), so the
        // eHMIS session cookie always stays on the same site
        if ((res.headers.get('content-type') || '').includes('text/html'))
            return new HTMLRewriter()
                .on('meta[name="dhis2-base-url"]', { element: (el) => el.setAttribute('content', url.origin) })
                .transform(out)
        return out
    },
}
