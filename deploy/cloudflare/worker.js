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
    const c = (j.choices && j.choices[0]) || {}
    const txt = (c.message && c.message.content) || ''
    try {
        return JSON.parse(txt)
    } catch {
        throw new Error(c.finish_reason === 'length' ? 'AI answer was too long' : 'AI answer was not valid json')
    }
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
    const limit = path === '/ai/fullreport' ? 150 : 40 // per 10 minutes (a full report makes up to 9 small requests, with retries)
    const now = Date.now()
    const k = key + path
    const arr = (HITS.get(k) || []).filter((t) => now - t < 600000)
    arr.push(now)
    HITS.set(k, arr)
    if (HITS.size > 5000) HITS.clear()
    return arr.length > limit
}
/** A calendar day ("12 March 2026", "12/03/2026", "2026-03-12"): never needed for aggregate statements. */
const DAY_DATE = /\b\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s+\d{4})?\b|\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/i
/** Text that reads like an individual case (a calendar day, an age, "she died", a title, a record number): such text is
 *  never sent to the provider. Checked on the raw text, before redaction, on every route. */
const caseLike = (t) =>
    DAY_DATE.test(String(t)) || /\b(mrs?|ms|aged \d+|\d+[- ]years?[- ]old|her (husband|baby|name)|(she|he) (died|was|had|came|arrived|delivered)|ip ?no|nin|patient name)\b/i.test(String(t))
/** Chat questions are free text typed by users: remove anything that looks like a personal identifier before it leaves. */
const redact = (q) =>
    String(q)
        .replace(new RegExp(DAY_DATE.source, 'gi'), '[date removed]')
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
    const all = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
        all.set(c, at)
        at += c.byteLength
    }
    return new TextDecoder().decode(all)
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

// Full report (overall and section reports). The prompt is fixed here, on the server: the browser sends only verified
// figures and the list of sections to write; it cannot change these instructions.
const FULL_REPORT_SYSTEM = `You are the lead author of an official Uganda Ministry of Health programme performance report on maternal, newborn, child and adolescent health (MNCAH) and immunisation (EPI). You write for the Ministry's programme managers, regional and district health teams, obstetricians, paediatricians, MPDSR committees and development partners.

SOURCE OF TRUTH
- You receive VERIFIED FACTS computed by the dashboard from eHMIS (DHIS2) data, grouped by report section, plus FIGURES (each with an id, a title and its plotted values in words).
- Use ONLY numbers that appear in the facts or figure values, written exactly as given (same decimals, same units, same period labels). Never calculate, round, add, subtract, average, estimate or invent any number, percentage, rate, count, rank or date. Never introduce national or international statistics that are not in the facts. When you want to describe size without a number, use words ("about half", "most", "a minority", "nearly all").
- Facility, district and region names may be used exactly as they appear in the facts. Never name or describe individual people or patients.
- If a section has no facts, write one short sentence saying the information is not available for this report; do not fill the gap.

REPORT STYLE
- Formal, clear Ministry of Health report English (UK spelling). Third person. No mention of AI, models, prompts, dashboards' internal workings or "the facts provided".
- Do NOT write any methodology: no description of data sources, formulas, denominators, numerators, colour bands, indicator definitions or how figures were calculated.
- Interpret, do not just list: explain what each result means for mothers, newborns and children and for service delivery (antenatal, intrapartum, newborn, postnatal care, referral, immunisation, the three delays).
- Compare with the target and with the comparison period where the facts give them. Name the best and weakest performing places where the facts give them.
- Be careful with causality: use "suggests", "is consistent with", "may reflect". Treat a sudden fall in a recent quarter that the facts flag as a reporting issue as a data issue, not a real fall in service use.
- Coverage indicators based on population estimates can legitimately exceed 100%: do not call that an error unless a fact says so.
- You may mark key phrases with **double asterisks** (sparingly).
- SECTION REPORTS: when the REPORT line names one programme (antenatal care, delivery and newborn care, immunisation, MPDSR or data quality), write strictly about that programme. Do not discuss other programme areas; keep the summary, discussion, challenges, conclusions, recommendations and way forward specific to it. Only the overall MNCAH & EPI report covers all areas and the links between them.
- MPDSR REPORTS must be detailed and clinical: name the leading causes of perinatal and maternal death, the facilities with their numbers, the three delays, the gaps in care (fetal heart monitoring, partograph use, decision-to-delivery interval, newborn resuscitation, anticonvulsants for pre-eclampsia/eclampsia, uterotonics for postpartum haemorrhage, blood transfusion, referral), the timeliness of notification and review, and the completeness of review records, exactly as given in the facts. Recommendations must target the specific gaps and facilities found (8 to 12 actions), including actions for MPDSR committees on review quality and follow-up of agreed actions.

SECTION GUIDANCE (write only the sections you are asked for, with exactly the ids given)
- "summary" (Executive summary): 3 to 4 paragraphs covering purpose and period, overall performance, the most important improvements and concerns across all areas, and the top priorities; then "points": 5 to 8 key findings, each a single sentence with its figure.
- "background" (Introduction and background): 2 to 3 paragraphs: why MNCAH and immunisation performance matter for Uganda, what this report covers (place, period, programme areas, comparison) and its purpose for planning and accountability. Use only the numbers in the facts.
- "area:<name>" (Results by programme area): 2 to 4 paragraphs interpreting the area's results (level against target, change over time, geographic variation, the strongest and weakest places); "points": 3 to 6 key findings; "figures": for EVERY figure listed for the section, an object entry figure-id -> 1 to 3 sentences of insight explaining what the figure shows and what it means (the pattern, the extremes, the gap to target, the direction of change).
- "scorecard" (Overall performance): 2 paragraphs on the overall pattern across places and indicators (where performance is consistently strong or weak, clusters of red results); "points": 3 to 5.
- "dq" (Data quality issues): 1 to 3 paragraphs on reporting completeness and timeliness, suspected outliers, inconsistent or impossible values and incomplete review records, and how these affect confidence in the results; "points": 3 to 5; "figures" insights as above.
- "discussion": 3 to 5 paragraphs LINKING the evidence across areas: how coverage and quality of care relate to mortality outcomes, what the death reviews explain about the aggregate figures, how data quality limits the conclusions, and the indicative outlook (projections only as given in the facts, described as indicative, assuming nothing changes, with their plausible range).
- "challenges" (Challenges and constraints): 1 short paragraph, then "points": 4 to 7 challenges, each grounded in a specific finding from the evidence (service delivery, quality of care, referral, surveillance and review, data and reporting). Do not invent challenges the evidence does not show.
- "conclusions": 1 to 2 paragraphs that answer: how is the place performing overall, what is improving, what needs urgent attention.
- "recommendations" (Recommendations and action plan): 1 short paragraph, then "actions": 6 to 10 prioritised actions, each an object {"action": specific and practical action tied to a finding, naming the place where relevant; "level": one of "National","Regional","District","Facility"; "responsible": the role or team responsible (e.g. "District Health Team", "Facility in-charges", "MPDSR committees", "Reproductive Health Division", "UNEPI", "Biostatistician"), never a person's name; "timeline": e.g. "Immediately", "Next quarter", "Within 6 months"; "indicator": the indicator that will show progress}. Include at least one data quality action.
- "wayforward" (Way forward): 1 to 2 paragraphs on the priorities for the next reporting period and how progress will be followed up.

OUTPUT
Return ONLY json: {"sections":[{"id":"...","paragraphs":["..."],"points":["..."],"figures":{"<figure id>":"insight"},"actions":[{...}]}]}
Include every requested section id, in the order requested. Omit "figures" and "actions" where they do not apply. Paragraphs are 2 to 6 sentences each.`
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
    const raw = await readLimited(request, path === '/ai/fullreport' ? 250000 : 40000)
    if (raw == null) return ok({ error: 'request too large' }, 413)
    let body
    try {
        body = JSON.parse(raw)
    } catch {
        return ok({ error: 'bad json' }, 400)
    }
    try {
        if (path === '/ai/ask') {
            const raw = String(body.question || '').slice(0, 600)
            if (caseLike(raw)) return ok({ error: 'Ask about indicators, places and periods only - case details are not sent.' }, 400)
            const q = redact(raw)
            const ctx = body.context || {}
            const msg = `Indicators (key: label): ${(ctx.indicators || []).join('; ')}\nPlaces available: ${(ctx.units || []).join('; ')}\nCurrently selected: ${ctx.selected || ''}, period ${ctx.period || ''}\nQuestion: ${q}`
            return ok(await deepseek(env, [{ role: 'system', content: ASK_SYSTEM }, { role: 'user', content: msg }], 400))
        }
        if (path === '/ai/fullreport') {
            const N = '\n'
            // aggregate statements only: identifiers are redacted, and a fact that still looks like a case (a calendar day,
            // a patient role, an age) is dropped before the provider call
            // every field (titles, headings, figure captions and values, facts) passes the case check on its raw text;
            // a case-like field is dropped (lists) or emptied (single fields) before anything reaches the provider
            const clip = (x, n) => {
                const raw = String(x == null ? '' : x).slice(0, n)
                return caseLike(raw) ? '' : redact(raw)
            }
            const list = (arr, n, len) => (Array.isArray(arr) ? arr : []).slice(0, n).map((f) => clip(f, len)).filter((t) => t)
            if ([body.title, body.unit, body.period, body.comparison].some((x) => x && caseLike(String(x)))) return ok({ error: 'request rejected: case-like text' }, 400)
            const ev = (Array.isArray(body.evidence) ? body.evidence : []).slice(0, 24).map((g) => '## ' + clip(g && g.title, 120) + N + '- ' + list(g && g.facts, 60, 900).join(N + '- '))
            const wr = (Array.isArray(body.write) ? body.write : []).slice(0, 16).map((w) => {
                const figs = (Array.isArray(w && w.figures) ? w.figures : []).slice(0, 8)
                    .filter((f) => f && !caseLike(String(f.title || '')) && !caseLike(String(f.fact || '')))
                    .map((f) => '- [' + clip(f.id, 12) + '] ' + clip(f.title, 200) + ' :: ' + clip(f.fact, 1600))
                const facts = list(w && w.facts, 60, 900)
                return '### id: ' + clip(w && w.id, 40) + ' — ' + clip(w && w.title, 120) + N + 'Facts:' + N + (facts.length ? '- ' + facts.join(N + '- ') : '(none)') + (figs.length ? N + 'Figures:' + N + figs.join(N) : '')
            })
            const head = ['REPORT: ' + clip(body.title, 160), 'Place: ' + clip(body.unit, 120), 'Period: ' + clip(body.period, 120)]
            if (body.comparison) head.push('Compared with: ' + clip(body.comparison, 120))
            const msg = head.join(N) + (ev.length ? N + N + '=== EVIDENCE FROM THE OTHER SECTIONS OF THIS REPORT (verified facts) ===' + N + ev.join(N + N) : '') + N + N + '=== SECTIONS TO WRITE, IN THIS ORDER ===' + N + wr.join(N + N)
            return ok(await deepseek(env, [{ role: 'system', content: FULL_REPORT_SYSTEM }, { role: 'user', content: msg }], 8000))
        }
        if (path === '/ai/insights') {
            const facts = (Array.isArray(body.facts) ? body.facts : []).map((f) => String(f).slice(0, 600)).filter((f) => !caseLike(f)).map(redact).slice(0, 30)
            if ([body.unit, body.period].some((x) => x && caseLike(String(x)))) return ok({ error: 'request rejected: case-like text' }, 400)
            const msg = `Unit: ${redact(String(body.unit || '').slice(0, 120))}\nPeriod: ${redact(String(body.period || '').slice(0, 120))}\nVerified facts:\n- ${facts.join('\n- ')}`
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
        // static site: reads only. A native form POST (sign-in page without its script) is bounced back to the sign-in
        // page; its body is never read, so no credential is processed or logged here.
        if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 303, headers: { location: '/signin.html', 'cache-control': 'no-store' } })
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
