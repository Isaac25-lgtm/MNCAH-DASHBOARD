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
    if (!read && !WRITE_ALLOWED.some((w) => w.methods.includes(method) && w.re.test(path)))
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
    const loc = out.get('location')
    if (loc && loc.startsWith(UPSTREAM)) out.set('location', loc.slice(UPSTREAM.length) || '/')
    // eHMIS pages that would take the user away (e.g. its own login app) are sent back to the dashboard
    if (loc && /\/dhis-web-login|login\.action/.test(loc)) out.set('location', '/')
    out.delete('content-security-policy')
    out.delete('strict-transport-security')
    out.set('cache-control', 'no-store')
    out.set('x-robots-tag', 'noindex, nofollow')
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out })
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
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
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h })
    },
}
