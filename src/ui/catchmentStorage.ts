export type Catchments = Record<string, number>
export type CatchmentEdits = Record<string, number | null>

function readStorage(key: string): Record<string, unknown> {
    try {
        const data = JSON.parse(localStorage.getItem(key) || '{}')
        return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
    } catch {
        return {}
    }
}

export function readCatchments(key: string): Catchments {
    return Object.fromEntries(Object.entries(readStorage(key))
        .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0))
}

export function pendingCatchments(key: string): CatchmentEdits {
    // The old pending record was a snapshot. Absence of a facility did not record a deletion.
    const current = Object.fromEntries(Object.entries(readStorage(key + ':ops'))
        .filter((entry): entry is [string, number | null] => entry[1] === null || (typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0)))
    return { ...readCatchments(key + ':pending'), ...current }
}

export function applyCatchmentEdits(base: Catchments, changes: CatchmentEdits): Catchments {
    const entries = new Map(Object.entries(base))
    for (const [id, value] of Object.entries(changes)) {
        if (value == null) entries.delete(id)
        else entries.set(id, value)
    }
    return Object.fromEntries(entries)
}
