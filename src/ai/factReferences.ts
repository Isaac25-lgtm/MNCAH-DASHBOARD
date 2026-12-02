// Quantitative text comes from complete dashboard facts, never from model-written numeric clauses.
const indicatorLabels = /\b(?:ANC[148]|IPTp?3|DPT[13]|MR1|OPV[013]|PCV3|ROTA2|IPV[12]|MALARIA[13]|HPV1|TD1|HEPB-BD)\b/gi
const quantities = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|billions?|trillions?|half|halves|thirds?|quarters?|single|double|twice|triple|dozens?|once|first|second|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/i

export const factTag = (index: number) => `[[fact:${index + 1}]]`

export function qualitativeText(text: string): boolean {
    const prose = text.normalize('NFKC')
        .replace(indicatorLabels, '')
        .replace(/\b(?:next|this|previous|each|last|reporting|coming) quarter\b/gi, 'period')
    return !/[\p{N}%‰‱]/u.test(prose) && !/[\p{Nl}\p{No}]/u.test(text) && !quantities.test(prose) && !/\[\[|\]\]|\b(?:a|an) (?:maternal |perinatal |neonatal )?(?:death|case|patient)\b/i.test(prose)
}

export function resolveFactLine(text: string, facts: readonly string[], allowedFacts?: ReadonlySet<string>): string | null {
    const line = text.trim()
    const tag = /^\[\[fact:([1-9][0-9]*)\]\]$/.exec(line)
    const fact = tag ? facts[Number(tag[1]) - 1] : facts.find((item) => item === line)
    if (fact !== undefined) return !allowedFacts || allowedFacts.has(fact) ? fact : null
    return line && qualitativeText(line) ? line : null
}
