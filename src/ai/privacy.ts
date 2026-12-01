// Chat questions are free text. Before anything is sent to the AI provider, the question is reduced to approved
// dashboard vocabulary: question words, indicator and programme terms, place names from the user's own unit tree,
// periods and small numbers. Anything else (personal names, case narratives, identifiers) is replaced by "…".
const BASE = `what which who how where when why is are was were the a an of in on for to by with and or not no show me give tell list
rank ranking top lowest highest best worst most least fewest compare comparison between versus vs over trend trends change changed changes
performance perform performing coverage rate rates ratio ratios data quality district districts region regions facility facilities
national uganda country city cities period month months quarter quarters year years last this previous same financial fy calendar
take open go page map maps overview deaths maternal perinatal neonatal newborn newborns stillbirth stillbirths fresh macerated
review reviews reviewed notification notifications notified mpdsr cdsr timeliness timely time percent percentage number numbers
count counts total average median above below target targets reached meet meets met many much more less than higher lower increase
increased decrease decreased improved improve improving worse worsened better doing do does did has have had any all each per explain
define definition meaning mean means about why can could should would will please help summary summarise summarize overall status
latest current recent now today since from until during jan feb mar apr may jun jul aug sep oct nov dec january february march april
june july august september october november december q1 q2 q3 q4 anc antenatal care visit visits first fourth eighth trimester ipt
ipt3 iptp hb haemoglobin hemoglobin iron folic acid ifa ultrasound scan teenage teen adolescent pregnancy pregnancies pregnant delivery
deliveries delivered institutional caesarean cesarean section c-section cs kmc kangaroo mothers resuscitation resuscitated
babies women epi immunisation immunization vaccine vaccines vaccination vaccinated dpt dpt1 dpt3 penta pentavalent measles mr mr1
bcg opv opv0 opv3 pcv pcv3 rota rota2 ipv malaria yf yellow fever hpv hpv1 td td1 hepb dropout drop-out outliers outlier completeness
reporting report reports hmis ehmis pmr fsbr mmr mortality cause causes asphyxia sepsis haemorrhage hemorrhage eclampsia
pre-eclampsia hypertension anaemia anemia delay delays avoidable factors referral referred`
export function makeVocab(extra: string[]): Set<string> {
    const v = new Set(BASE.toLowerCase().split(/\s+/).filter(Boolean))
    for (const e of extra) for (const w of e.toLowerCase().split(/[^a-z0-9-]+/)) if (w.length > 1) v.add(w)
    return v
}
/** Returns the question with every unapproved word replaced by "…", and how much of it was kept. */
export function safeQuestion(q: string, vocab: Set<string>): { text: string; kept: number } {
    const toks = q.split(/(\s+|[,.;:!?()"'])/)
    let words = 0
    let kept = 0
    const out = toks.map((t) => {
        if (!t || /^\s+$/.test(t) || /^[,.;:!?()"']$/.test(t)) return t
        words++
        const w = t.toLowerCase()
        if (vocab.has(w) || /^(?:\d{1,4}(?:\.\d+)?%?|\d{4}[/-]\d{2}|fy\d{2,4}(?:\/\d{2})?)$/.test(w)) {
            kept++
            return t
        }
        return '…'
    })
    // a day of the month next to a month name ("12 March", "March 12") is a case date, never an aggregate period
    const MON = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/i
    const idx = out.map((t, i) => (t && !/^\s+$/.test(t) && !/^[,.;:!?()"']$/.test(t) ? i : -1)).filter((i) => i >= 0)
    idx.forEach((i, j) => {
        const t = out[i]
        if (!/^\d{1,2}(st|nd|rd|th)?$/i.test(t) || +t.replace(/\D/g, '') > 31) return
        const prev = j > 0 ? out[idx[j - 1]] : ''
        const next = j < idx.length - 1 ? out[idx[j + 1]] : ''
        if (MON.test(prev) || MON.test(next)) {
            out[i] = '…'
            kept--
        }
    })
    return { text: out.join('').replace(/(…\s*){2,}/g, '… '), kept: words ? kept / words : 1 }
}
