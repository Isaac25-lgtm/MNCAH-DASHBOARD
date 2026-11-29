// Structured fields of the eHMIS death review forms used by the MPDSR review-findings analysis.
// Verified against eHMIS metadata (E03) and validated by reproducing the owner's Acholi FY2025/26 deck slides 9-10 (E34).

/** MCH 017 perinatal death review */
export const PDR = {
    program: 'HjkGOlFiGij',
    stage: 'CGz50G2MY16',
    type: 'TiPl1iLI30H', // option set: Fresh Still Birth / Macerated still Birth / Neonatal Death
    causeFlags: {
        'Birth asphyxia': 'apgGGC11v8Y',
        Septicaemia: 'jSaonaOE68O',
        'Congenital anomalies': 'UaGg4B3DUac',
        'Birth trauma': 'xjeIBJ2XyPd',
        Tetanus: 'Q6HnSrUTl39',
        Unknown: 'Y5T6DMJiZPJ',
    } as Record<string, string>,
    /** free-text "specify"/"other" fields: only the presence of text is used (server-side filter), never the content */
    prematuritySpecify: 'H4iDsba7jkw',
    otherText: 'xYenYvBElrk',
    weight: 'bDWkcVeQLUc',
    weeks: 'm8jUvzBgYga',
    fetalHeart: 't1udXNXQ5hc',
    partograph: 'aLvTannWmvI', // option set
    partographCorrect: 'o69aE6o8LfO',
    resus: 'x7k2caL4psq',
    apgar5: 'Cds8LIY8h4j',
    anc: 'GOC04o3duHu',
    ancVisits: 'laCeT3RhMUh',
    hivTest: 'ywMAGkuvTjq',
    syphilisTest: 'DPG74K71T7a',
    hbTest: 'noTA8bNu7Er',
    referred: 'bS24JUbPyQv',
    knownConditions: {
        'Antepartum haemorrhage': 'Wb2SCeKzukC',
        Hypertension: 'c78xosOwe3g',
        'Pre-labour rupture of membranes': 'wXDjq0ttSDX',
        Diabetes: 'S6o6VBlyOWf',
        Anaemia: 'ccwzYUHvWIT',
        UTI: 'mRZoapzYOlM',
        Malaria: 'fdBg2KI2irO',
        'Multiple pregnancy': 'w4GmUG25zuQ',
    } as Record<string, string>,
}

/** MCH 020 maternal death review */
export const MDR = {
    program: 'k7i7qPFQV5n',
    stage: 'YXed7PnLRco',
    /** structured cause checkboxes (TRUE_ONLY), with the form code used for grouping */
    causes: {
        CD01: 'xiAXjQxZDSW', CD02a: 'W3mgyMha0N0', CD02b: 'D5E0lOCtKdM', CD03a: 'Ws8mQOp3DZr', CD03b: 'a7HrnNVPtZN', CD04: 'wdLRU8IixLi',
        CD05a: 'c2Sn7Z6RuK4', CD05b: 'czaXNYJ31Rv', CD05c: 'gQjgm8foJPK', CD06a: 'SLRPjzRPpEJ', CD06b: 'o3yTjUABKux', CD06c: 'fUmxaY8tsVf',
        CD06d: 'p2TjG5L7gfw', CD06e: 'iteIkVf68jY', CD06f: 'H7Pf8ugBfpf', CD07a: 'lSD9vEkw81r', CD07b: 'mXZw0MFlC5e', CD07c: 'Np2XQF1gkaU',
        CD07d: 'hSmmYHV1eXV', CD08a: 'ysxdiOCjH6k', CD08b: 'SjWjZutC1E3', CD08c: 'cvuMwVvOqSf', CD09a: 'Wmr2Tfb78Sr', CD09b: 'jaKQ29Wtkgf',
        CD09c: 'RCJft99OvwF', CD10a: 'bXLyj6Ji4S6', CD10b: 'NmJeFoUzFkZ', CD10c: 'wnWYNBh9RgG', CD11a: 'nsKFNg9Gtre', CD11b: 'EuCwEEMz8aI',
        CD11c: 'PgzM8wZ40JY', CD11d: 'z9dBvqJpKwj', CD11e: 'YT7LqMINLqE', CD11f: 'QBBXVaURSuW', CD11g: 'Cj8qlrArHUx', CD11h: 'b5zLzM2rm0o',
        CD12a: 'uFoaTRJ16Ch', CD12b: 'K4FUK590rIU', CD12c: 'dS59fSBJBQA', CD12d: 'Qu7CiFZwIvD', CD14: 'C3RST8YWsXt',
    } as Record<string, string>,
    causeLabels: {
        CD01: 'Ectopic pregnancy', CD02a: 'Spontaneous abortion', CD02b: 'Spontaneous abortion — haemorrhage', CD03a: 'Induced abortion — sepsis', CD03b: 'Induced abortion — trauma',
        CD04: 'Trophoblastic disease', CD05a: 'Placenta praevia', CD05b: 'Abruptio placenta', CD05c: 'Abruptio placenta with hypertension', CD06a: 'Uterine atony',
        CD06b: 'Ruptured uterus — obstructed labour', CD06c: 'Ruptured uterus — previous scar', CD06d: 'Retained placenta', CD06e: 'PPH after caesarean section', CD06f: 'PPH from tears',
        CD07a: 'Sepsis after obstructed labour', CD07b: 'Sepsis after normal delivery', CD07c: 'Sepsis after caesarean section', CD07d: 'Sepsis after CS for obstructed labour',
        CD08a: 'Pre-eclampsia / eclampsia', CD08b: 'HELLP syndrome', CD08c: 'Chronic hypertension', CD09a: 'Malaria', CD09b: 'HIV/AIDS', CD09c: 'Severe anaemia',
        CD10a: 'Anaesthesia — general', CD10b: 'Anaesthesia — spinal', CD10c: 'Anaesthesia — epidural', CD11a: 'Cardiac disease', CD11b: 'Endocrine', CD11c: 'Gastrointestinal',
        CD11d: 'Central nervous system', CD11e: 'Respiratory', CD11f: 'Haematological', CD11g: 'Genito-urinary', CD11h: 'Malignancy', CD12a: 'Road traffic accident',
        CD12b: 'Assault', CD12c: 'Sexual and gender-based violence', CD12d: 'Suicide', CD14: 'Unknown',
    } as Record<string, string>,
    delays: {
        // Delay 1 - deciding to seek care (woman, family, community)
        'Delay before seeking care': ['pPh6aWTVYy6', 1, 'community'],
        'Refused treatment or admission': ['mbMXko6mJ76', 1, 'community'],
        'Used herbal medication': ['z4DOgPw6u1r', 1, 'community'],
        'Refused transfer to a higher facility': ['v0RVtdOooWj', 1, 'community'],
        'Lack of partner support': ['wl2u80BWUW3', 1, 'community'],
        // Delay 2 - reaching care
        'Delay reaching a health facility': ['VrK0mAtC71u', 2, 'community'],
        'No transport from home to facility': ['afDz7SrXJkc', 2, 'community'],
        'No transport between facilities': ['zhJUTM68Wdg', 2, 'system'],
        // Delay 3 - receiving adequate care (facility)
        'Lack of blood products / supplies': ['LKJ2GkQQENR', 3, 'system'],
        'Lack of appropriate medicines / lab supplies': ['qSJrMFj4w3P', 3, 'system'],
        'Lack of other supplies / equipment': ['CGrsGzHMtXA', 3, 'system'],
        'Inadequate numbers of staff': ['ZqJkxkB43X7', 3, 'system'],
        'Absence of critical human resource': ['k2jCcL71nT7', 3, 'system'],
        Misdiagnosis: ['YbImSbfvC5l', 3, 'worker'],
        'Inappropriate intervention / treatment / dose': ['fWX9YfpLgCJ', 3, 'worker'],
        'Staff lack of skill / expertise': ['AeVA9HtmnmF', 3, 'worker'],
        'Staff professional misconduct': ['GFX51oJqAJG', 3, 'worker'],
    } as Record<string, [string, 1 | 2 | 3, 'community' | 'system' | 'worker']>,
    stayDays: 'IH7NTNcSZYk',
    stayHours: 'ww21ycTPDb6',
    stayMins: 'BJXbwUs4tGF',
    referred: 'iAgu1y93XAB',
    deadOnArrival: ['PkkDS8oCueZ', 'JrphiR5eL7e', 'UktXJadJhId', 'Wkx3fzsB2dd', 'Agzf9GaJ6G2'],
    unconscious: ['QkwqwhwVBSx', 'm9XP3U3zhGs', 'dzhuimTFxAp', 'lOEl43oH1YS', 'iUSa5C2APFN'],
    age: 'iJqBq0kQtWO',
    gravida: 'wmNrbtFpcdy',
    para: 'ByIsCiqkq4v',
    ancBooked: 'QidQVyBFspW', // option set
    ancVisits: 'hZlRNVrmS1y',
}

/** Cause groups as used in the owner's deck (slide 10). Mentions may overlap: a review can tick several causes. */
export function maternalCauseGroups(code: string): string[] {
    if (code === 'CD03a') return ['Abortion / ectopic / trophoblastic', 'Pregnancy-related sepsis']
    if (/^CD0[1-4]/.test(code)) return ['Abortion / ectopic / trophoblastic']
    if (/^CD0[56]/.test(code)) return ['Obstetric haemorrhage']
    if (/^CD07/.test(code)) return ['Pregnancy-related sepsis']
    if (/^CD08/.test(code)) return ['Hypertensive disorders']
    if (code === 'CD09a') return ['Malaria']
    if (code === 'CD09c') return ['Severe anaemia']
    if (/^CD(09|11)/.test(code)) return ['Indirect / pre-existing conditions']
    if (/^CD10/.test(code)) return ['Anaesthesia complications']
    if (/^CD12/.test(code)) return ['Injury / non-obstetric']
    if (code === 'CD14') return ['Unknown']
    return ['Other']
}
