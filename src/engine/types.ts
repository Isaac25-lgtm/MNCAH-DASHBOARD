// Core types shared by the calculation engine, the data loader and the UI.

export type Band = 'G' | 'Y' | 'R' | 'B' | 'N'

export interface IndicatorBands {
    green?: number
    yellow?: number
    green_max?: number
    green_strict?: boolean
    yellow_max?: number
    yellow_strict?: boolean
    green_lo?: number
    green_hi?: number
    yellow_lo?: number
    yellow_hi?: number
}

export interface Indicator {
    key: string
    label: string
    unit: string // '%', '/1,000', '/100,000'
    orientation: 'higher' | 'lower' | 'range'
    bounded: boolean
    bands: IndicatorBands
}

export interface Registry {
    version: string
    indicators: Indicator[]
    antigens: string[]
}

/** Organisation unit as used by the dashboard. level: 1 national, 2 region, 3 district/city, 6 facility. */
export interface OrgUnit {
    id: string
    name: string
    level: number
    parent: string | null
    children: string[]
}

export type Series = number[]

export interface RepSeries {
    act: Series
    exp: Series
    ont: Series
}

/**
 * Monthly aggregate data for the leaves of the hierarchy (districts/cities, and facilities when loaded).
 * Every series is aligned to `months` (YYYYMM).
 */
export interface Dataset {
    months: string[]
    units: Record<string, OrgUnit>
    root: string
    agg: Record<string, Record<string, Series>>
    epi: Record<string, Record<string, { u1: Series; all: Series }>>
    mpdsr: Record<string, Record<string, Series>>
    rep: Record<string, { r105: RepSeries; r108: RepSeries }>
    /** MPDSR wrong (negative) and unknown death dates per facility, monthly counts only */
    mpdsrFac?: Record<string, Record<string, Series>>
    /** districts whose facilities have complete MPDSR counts (notifications, reviews, timeliness) loaded */
    mpdsrFacOk?: Record<string, boolean>
    /** per district: MPDSR records entered above facility level (sub-county/district), by metric and month */
    mpdsrAbove?: Record<string, Record<string, Series>>
    /** per district: district total vs facilities + above-facility records, summed over the months loaded */
    mpdsrRecon?: Record<string, { metric: string; district: number; facilities: number; aboveFacility: number; unexplained: number }[]>
    facNames?: Record<string, string>
    /** facility -> district/city, for facilities seen in MPDSR lines */
    facDistrict?: Record<string, string>
    /** timeliness metrics that could not be computed (no certificate access, or an incomplete pull): shown as 'not available', never 0% */
    mpdsrUnavailable?: string[]
    /** HMIS batches that could not be loaded (after a retry): figures that depend on them are withheld, never shown as 0 */
    loadGaps?: { source: 'agg' | 'epi' | 'rep'; months: string[] }[]
}

/** Population by district/city UID, then by calendar year ("2024".."2030"). */
export type PopulationTable = Record<string, Record<string, number>>

export interface Period {
    id?: string
    label: string
    months: string[]
    /** calendar-year preset: population of that year (owner rule D-045) */
    cy?: number | null
    partial?: boolean
    custom?: boolean
    missing?: boolean
}

/** [value, band, numerator, denominator] */
export type ScoreCell = [number | null, Band | null, number, number]

export interface Aggregate {
    s: Record<string, number>
    e: Record<string, { u1: number; all: number }>
    mp: Record<string, number>
    P: number
    ifaBreak: boolean
}
