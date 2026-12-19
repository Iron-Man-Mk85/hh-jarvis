export const boosterStatusKey = 'HHPlusPlusBoosterStatus';

const timedRarities = new Set(['common', 'rare', 'epic', 'legendary']);
// All Mastery and Leagues Mastery have the same identifiers across the games.
const leagueMythics = new Set(['MB2', 'MB8']);

interface EquippedBooster {
    item?: { rarity?: string; identifier?: string };
    endAt?: number | string;
    lifetime?: number | string;
    usages_remaining?: number | string;
}

function parse<T>(value: string | null): T | null {
    try {
        return JSON.parse(value ?? 'null');
    } catch {
        return null;
    }
}

function equippedBoosters(): EquippedBooster[] {
    const saved = parse<{ normal?: EquippedBooster[]; mythic?: EquippedBooster[] }>(localStorage.getItem(boosterStatusKey));
    if (Array.isArray(saved?.normal) && Array.isArray(saved.mythic)) return [...saved.normal, ...saved.mythic];

    return [...document.querySelectorAll('header .script-booster-status .slot:not(.empty)[data-d]')]
        .flatMap(slot => parse<EquippedBooster>(slot.getAttribute('data-d')) ?? []);
}

export function readLeagueBoosters() {
    const expirations: number[] = [];
    const mythicCharges: number[] = [];
    for (const booster of equippedBoosters()) {
        const { rarity = '', identifier = '' } = booster?.item ?? {};
        if (timedRarities.has(rarity)) {
            const expiry = Number(booster.endAt ?? booster.lifetime) * 1000;
            if (Number.isFinite(expiry) && expiry > 0) expirations.push(expiry);
        } else if (rarity === 'mythic' && leagueMythics.has(identifier)) {
            const charges = Number(booster.usages_remaining);
            if (Number.isInteger(charges) && charges > 0) mythicCharges.push(charges);
        }
    }
    return { expirations, mythicCharges };
}
