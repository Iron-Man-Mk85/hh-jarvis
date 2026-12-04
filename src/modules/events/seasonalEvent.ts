export const seasonalOverviewId = 'home_tab_container';
export const seasonalMarketId = 'market_tab_container';

export function getSeasonalPanel() {
    const tab = new URLSearchParams(location.search).get('tab') || seasonalOverviewId;
    return tab === seasonalOverviewId || tab === seasonalMarketId ? document.getElementById(tab) : null;
}

export function getSeasonalControls(panel: HTMLElement) {
    return document.querySelector<HTMLElement>('#mega-event-tabs, .tabs-switcher:has(> #home_tab)') ?? panel;
}

const characterSlots = '.slot:is(.slot_girl, .slot_girl_shards), .slot:has(img[src*="/pictures/girls/"])';

export function getSeasonalRewardNames(panel: HTMLElement) {
    if (panel.id === seasonalOverviewId) {
        // The game roster keeps the display order and includes already owned rewards.
        const roster = (window.girls ?? []).map(({ name, girl }) => girl?.name || name || '');
        if (roster.length && roster.every(name => name.trim())) return roster;
    }

    const market = panel.id === seasonalMarketId;
    return [...panel.querySelectorAll(characterSlots)].map(slot => {
        // Owned market cards only render the name in the progress bar outside the slot.
        const card = market ? slot.closest('.shop-item') ?? slot : slot;
        const image = slot.querySelector<HTMLImageElement>('img[src*="/pictures/girls/"]');
        return card.querySelector('.shards[name]')?.getAttribute('name') || image?.alt || image?.title || '';
    });
}
