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
    babyAgeMin: 'rjoVXlCWLYM',
    babyAgeHours: 'rDI0uhcVLAk',
    babyAgeDays: 'quKRjZzkSRA',
    referredFrom: 'o03g3QSYR0b', // option set: HC / Hospital / TBA / VHT
    sex: 'ZBvxrMFv9aW',
    pregType: 'CY6W9fagQ0e', // Singleton / Multiple
    place: 'LjrdbcFRI1d', // place of delivery
    mode: 'CQUQiCpk4um', // mode of delivery
    motherAge: 'hTYVRRvhYEt',
    parity: 'gnNPEZQc8io',
    hivResult: 'VnDcrZ4gCdR',
    arv: 'VtF7Nx2yjat',
    syphilisResult: 'qnhVulYBuyO',
    hepB: 'riyahnxUdTf',
    decisionInterval: 'eL4O6FOxzcr', // decision-to-delivery interval for CS / instrumental delivery
    vaginalDespiteCS: 'MRJAZcGBg14',
    /** TRUE_ONLY ticks: a blank means "not ticked" (not given or not recorded) */
    ancInterventions: { 'IPTp dose 1': 'MEk5ws6HFaz', 'IPTp dose 2': 'kKZnZPrggaX', 'IPTp dose 3': 'J8cM570ZGHa', 'IPTp dose 3+': 'biBZmUjxguG', 'Td dose 1': 'EC4nyhCs66y', 'Td dose 2': 'wizIGlVHHLE', 'Td dose 3': 'WYGPAumPdxH' } as Record<string, string>,
    resusActions: { Stimulation: 'mkQMb4ANZ1C', Suction: 'x7fsCQzTP4G', 'Bag and mask ventilation': 'HeOmzW0Bj8f', 'Oxygen given': 'IELb95GgJhj', 'Chest compressions (CPR)': 'yCUx2f9ed7R', 'Endotracheal intubation / positive-pressure ventilation': 'YPDveEOR7Cz', Medication: 'CprvAYJIWNv' } as Record<string, string>,
    resusBy: { Midwife: 'q4YXJgj2sIZ', Doctor: 'PlzGmmIbpK5', Nurse: 'LF6ukmshijY', Anaesthetist: 'bRddgcYH9Qn', Trainee: 'fv703VfWJli' } as Record<string, string>,
    admissionReasons: {
        'Difficult breathing': 'OeL1eJ2tGsN', 'Difficult feeding (baby)': 'qaJDxXfEWPv', Hypothermia: 'T609w4wbcim', Septicaemia: 'XoWWbJlnMsi', Convulsions: 'Hq66gDflc5k',
        'Difficult breastfeeding (mother)': 'Rqn5P8xXXqp', Hypoglycaemia: 'prGljHyx851', Fever: 'M5zzpq6O4xU', Jaundice: 'WlknV4Af2se', Bleeding: 'vnKvRqyjngA', 'Bulging fontanelle': 'YV5WasxuoTN', Anaemia: 'cbCv995TsyQ',
    } as Record<string, string>,
    /** avoidable factors on the perinatal form: [uid, delay (0 = other), level]. Several are on the form but never used nationally. */
    avoidable: {
        'Delay in seeking care': ['hRprz4XEDrz', 1, 'community'],
        'Refusal of treatment or admission': ['RDZmJ4Gmc4L', 1, 'community'],
        'Herbal medication used by the mother': ['Qz8q3XBSjy7', 1, 'community'],
        'Refused transfer to a higher facility': ['k2TAhDXqlfd', 1, 'community'],
        'Lack of partner support': ['gpsCp6L5MHc', 1, 'community'],
        'Delay in reaching the health facility': ['EV93HrESugB', 2, 'community'],
        'No transport from home to facility': ['gnGGrkTImYG', 2, 'community'],
        'No transport between facilities': ['c0AUhrgQFrP', 2, 'system'],
        'Delay in providing care at the facility': ['MFBT0aG5S6p', 3, 'system'],
        'Lack of supplies and drugs, including blood': ['LfjWOPewHml', 3, 'system'],
        'Lack of blood products and consumables': ['tcDXmTEHLzk', 3, 'system'],
        'Lack of other medical supplies and equipment': ['hF2ukgby2eY', 3, 'system'],
        'Lack of resuscitation equipment': ['rLyf2TuYbn3', 3, 'system'],
        'Inadequate numbers of staff': ['X7IrhmUEdET', 3, 'system'],
        'Absence of critical human resources': ['SVPoIi25jCw', 3, 'system'],
        Misdiagnosis: ['We0QqTPk1Oj', 3, 'worker'],
        'Inappropriate intervention': ['sFrh6MH8xJ2', 3, 'worker'],
        'Staff lack of skill / expertise': ['cgYi5jj7r2w', 3, 'worker'],
        'Staff professional misconduct': ['mwmaHTiegIB', 3, 'worker'],
        'Other avoidable factor (described in text)': ['pRYm5u9S8Ag', 0, 'other'],
    } as Record<string, [string, 0 | 1 | 2 | 3, 'community' | 'system' | 'worker' | 'other']>,
    /** free-text fields: presence only (server-side), content never read */
    avoidableComments: 'BOUN3iTMTzU',
    agreedActions: 'nAc07V7ZYUL',
    knownConditions: {
        'Antepartum haemorrhage': 'Wb2SCeKzukC',
        Hypertension: 'c78xosOwe3g',
        'Pre-labour rupture of membranes': 'wXDjq0ttSDX',
        Diabetes: 'S6o6VBlyOWf',
        Anaemia: 'ccwzYUHvWIT',
        UTI: 'mRZoapzYOlM',
        Malaria: 'fdBg2KI2irO',
        'Multiple pregnancy': 'w4GmUG25zuQ',
        'Drugs / medicines': 'qa379ul9HX5',
        'Trauma (accidental)': 'W3PCd6BTecX',
        'Gender-based violence': 'M9lvHItvuaq',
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
    outcome: 'aCzqBYUkfDe', // outcome of pregnancy
    marital: 'eTVI19PiJmM',
    referredFrom: 'eJwpqR9t7YM', // facility type
    labour: 'J11gxMDNvv7', // Yes / No / Unknown
    delivered: 'PbayNOhXnyx',
    daysAfter: 'LFYN9XzE4cB', // days after delivery/abortion (99/999 used as "unknown")
    place: 'AqXDMjrPUEE', // place of delivery (facility type)
    babyWeight: 'XW2CKaAiMKc',
    partogramFilled: 'E0OEw6yVcJm',
    partogramCorrect: 'v9BgVEytqsi',
    autopsyRequested: 'js6jQi1rx1j',
    autopsyPerformed: 'smzNleAK8sl',
    legibility: 'r5yWFdUMvnH',
    vitals: { 'Blood pressure': 'Rrs7OQx1yMS', Temperature: 'rn8cGimwQ3a', Respiration: 'OWhIguUYA66' } as Record<string, string>,
    mode: { 'Spontaneous vaginal': 'TKWaMxLDj7J', 'Vaginal breech': 'kHdz10PWtjp', 'Vacuum extraction': 'brmlMKiNrZt', Forceps: 'On3EvqCavl1', 'Emergency caesarean section': 'NAnhGvDjMRF', 'Elective caesarean section': 'sju2IsSkUZG', 'Destructive operation': 'Wy8zkenyVr4' } as Record<string, string>,
    assistant: { Doctor: 'OP5Jr95bkkW', Midwife: 'BLbGQB5NTX1', Nurse: 'WrZqX34guzs', 'Nursing assistant': 'ZMq8DHxtwCP', 'Traditional birth attendant': 'OdQkbYCACsT', 'Family member': 'ZOZFaanQLAD', 'Self (no assistant)': 'YHBzpuYWQg1' } as Record<string, string>,
    complications: { 'Postpartum haemorrhage': 'owuXac0M85O', 'Shock / sudden collapse': 'Xo0I6fvmmha', Sepsis: 'A1eKHTfGYfT', 'Antepartum haemorrhage': 'LA1WtCaWi2M', Eclampsia: 'Yj5FTl1DukQ', 'Ruptured uterus': 'brdup6zLcEo' } as Record<string, string>,
    /** condition on admission by phase: [abnormal vital signs, unconscious, dead on arrival] */
    admission: {
        Abortion: ['GropdEXdkL0', 'QkwqwhwVBSx', 'PkkDS8oCueZ'],
        'Ectopic pregnancy': ['f0L5gbFIYgN', 'm9XP3U3zhGs', 'JrphiR5eL7e'],
        Antenatal: ['ezA6qoeiMaY', 'dzhuimTFxAp', 'UktXJadJhId'],
        Intrapartum: ['LI8e6zZG0A4', 'lOEl43oH1YS', 'Wkx3fzsB2dd'],
        Postpartum: ['HN4IkP51eko', 'iUSa5C2APFN', 'Agzf9GaJ6G2'],
    } as Record<string, [string, string, string]>,
    /** interventions received, by phase: [early pregnancy, antenatal, intrapartum, postpartum] (TRUE_ONLY ticks) */
    interventions: {
        'IV fluids': ['aOIkElUMfoW', 'BWKDsGUDEH3', 'oxXg2PTeAok', 'Nk5boO6Q7Yu'],
        'Blood transfusion': ['kFUUPTSrZCS', 'VBEFSU4Ezo2', 'fvecJ8TFPRc', 'S5eg3TWIQIp'],
        Uterotonics: ['PBi1HNrSiFj', 'CLQ9osUSTea', 'LfkUUKPomSf', 'h5vsX113hKC'],
        Anticonvulsants: ['qgkXe3wF21D', 'rJfruTDzbma', 'lXdAZeKZn4m', 'emdE43QBqPp'],
        Anaesthesia: ['arW1EL6XQpE', 'F4qzhohON5N', 'kEhmeGfdTGB', 'zKodyA6Vp1b'],
        'Caesarean section': ['lRT0g2bRtwZ', 'MfICS1uUUdJ', 'NuHtNZpdXaD', 'qNNcwXQDFVE'],
        Laparotomy: ['PpzqCyOQzuS', 'xGFSkHjvgKn', 'EBjGwPPITzl', 'EDk9wmKnego'],
        Hysterectomy: ['I9wJoLNkSUp', 'UO6JbM183Yj', 'oZzfT8loS4B', 'G9pNk0X5wJE'],
        'Repair of uterus': ['AqsuNrGpPha', 'BfyxdIRVPCG', 'QspOEbJwvrn', 'V8TuWcrMFE2'],
        'Manual removal of placenta': ['oStdvpxWD7g', 'NY7O9X3XNRv', 'hyQ9IWF9uEo', 'ObzLdxNcGZY'],
        Evacuation: ['hUT25oOxMmX', 'zRnpKj8GISp', 'qm3ga81qmEC', 'LojuydZv8Me'],
        'Instrumental delivery': ['OeuIhu9K7XC', 'bypev1wrHaJ', 'N7eTWuQRdy7', 'vi73Sj73I1P'],
        'Perineal repair': ['HXSJvazF11O', 'lz77rqS6fIo', 'Dhq6iXq1c1Z', 'wde8p5nd32l'],
    } as Record<string, [string, string, string, string]>,
    /** free-text fields: presence only (server-side), content never read */
    textPresence: { 'Case summary written': 'hWzBd1Xsx6W', 'Avoidable factors / missed opportunities commented': 'LHUCVsYD4Cb', 'Recommendations & follow-up actions written': 'KijgmSoHqpQ', 'Missing patient-file data commented': 'u1rYtM6BXV5' } as Record<string, string>,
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
