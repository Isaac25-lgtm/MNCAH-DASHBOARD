// eHMIS (DHIS2 2.43) identifiers, verified during the feasibility investigation (E15-E30).

export const NATIONAL = 'akV6429SUqu'

/** HMIS 105/108 data elements (monthly aggregates). anc1_u15 / anc1_1519 are category option combos of ANC1. */
export const DX: Record<string, string> = {
    anc1: 'Q9nSogNmKPt', anc1_u15: 'Q9nSogNmKPt.JtoaNPpY2BF', anc1_1519: 'Q9nSogNmKPt.PwuKTzy4vLJ', tri1: 'uUYRrEU5iOB',
    anc4: 'RnLOFSYaAhp', anc8: 'xzZZOy6cmr8', ipt3: 'DuMMAbvDfjn', hb: 'Y94ON8bFTQ8', us: 'b2KqlfIjy95',
    ifa_new: 'nmpvshKHVV5', ifa_old: 'smPWpOF5cBg', deliv: 'idXOxt69W0e', lb: 'fEz9wGsA6YU', cs: 'sDLD6q8wOCn',
    kmc_n: 'X6rK1GHbLYp', lbw: 'P1MyPWVxi5T', asph: 'nnmOsAUssg9', resus: 'h5qpxtCVwAp', fsb: 'T8W0wbzErSF',
    msb: 'ULL9lX3DO7V', nd: 'oYyevZODdQp', md: 'F8Iz6QcexWB',
}

/** EPI doses (HMIS 105); the "<1 year" category option is detected by name (contains "<1"). */
export const ANTIGENS: Record<string, string> = {
    BCG: 'MxAg9De4cra', OPV0: 'eEllJg5kQn6', 'HepB-BD': 'yJgPv7Q9lS1', OPV1: 'G4uZN2Y4oAG', OPV3: 'HLyPaHaoHSu',
    DPT1: 'Ys31ug5E3f1', DPT3: 'ujs4ipzA4tb', PCV3: 'QHawVF72X6E', Rota2: 'QFolEgl8SEB', IPV1: 'ehj9x0CXNN5',
    Malaria1: 'umOw6ICceuL', Malaria3: 'xZTA1fYRqy8', MR1: 'WAjgHQVxVVm', YF: 'Ln0EgQilDUI', HPV1: 'Gtk7tbHfVfj', Td1: 'oj4ttY118Fg',
}

/** Reporting completeness: HMIS 105 (section 02-03) and HMIS 108. */
export const DATASETS = { r105: 'ic1BSWhGOso', r108: 'EBqVAQRmiPm' } as const
export const REPORT_METRICS = { act: 'ACTUAL_REPORTS', exp: 'EXPECTED_REPORTS', ont: 'ACTUAL_REPORTS_ON_TIME' } as const

/** MPDSR event programmes and their stages: notifications and reviews, perinatal and maternal. */
export const MPDSR_PROGRAMS = {
    pdn: { program: 'gMC8hUMD4Zi', stage: 'XO582jJT6aP', label: 'Perinatal death notification (MCH 019)' },
    pdr: { program: 'HjkGOlFiGij', stage: 'CGz50G2MY16', label: 'Perinatal death review (MCH 017)' },
    mdn: { program: 'ZJRDIb1joXP', stage: 'vdKfzGrAVXa', label: 'Maternal death notification (MCH 004)' },
    mdr: { program: 'k7i7qPFQV5n', stage: 'YXed7PnLRco', label: 'Maternal death review (MCH 020)' },
} as const

/** Timeliness inputs. Notifications carry the date of death; reviews link to the HMIS 100 death certificate (MCCD). */
export const TIMELINESS = [
    { key: 'mdn', column: 'qWAqTjmR6Dj', metric: 'mat_notif', limitDays: 1, via: 'date' },
    { key: 'pdn', column: 'lN4hzVULEdF', metric: 'per_notif', limitDays: 1, via: 'date' },
    { key: 'mdr', column: 'ZKBE8Xm9DJG', metric: 'mat_review', limitDays: 7, via: 'mccd' },
    { key: 'pdr', column: 'ZKBE8Xm9DJG', metric: 'per_review', limitDays: 7, via: 'mccd' },
] as const
export const MCCD_PROGRAM = 'vf8dN49jprI'

/** Child death review programme (0 events nationally at investigation time; section reserved). */
export const CDR_PROGRAM = 'EIdLkJfyJ6s'
