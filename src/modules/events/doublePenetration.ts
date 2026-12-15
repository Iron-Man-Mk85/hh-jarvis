import type { EventReward } from '../../game-types';
import { eventTabControls } from '../art-preview/rewardControlPosition';

const dpPanel = '#events #dp-content';

export function isDoublePenetration() {
    return Boolean(document.querySelector(dpPanel));
}

export function getDoublePenetrationTitle() {
    return document.querySelector(`${eventTabControls} .event-title.active`)?.textContent ?? undefined;
}

function getSlotName(slot: Element) {
    const shardsName = slot.querySelector('.shards[name]')?.getAttribute('name');
    if (shardsName) return shardsName.trim();
    const data = slot.querySelector('[data-new-girl-tooltip]')?.getAttribute('data-new-girl-tooltip');
    if (!data) return '';
    try {
        const { name } = JSON.parse(data);
        return typeof name === 'string' ? name.trim() : '';
    } catch {
        return '';
    }
}

export function getDoublePenetrationRewardTracks(): EventReward[][] {
    const panel = document.querySelector(dpPanel);
    if (!panel) return [];
    const tracks = ['free-slot', 'paid-slot'].map(track => {
        const slots = panel.querySelectorAll(`.tiers-progression .${track} .slot:is(.slot_girl, .slot_girl_shards)`);
        return [...new Set([...slots].map(getSlotName).filter(Boolean))].map(name => ({ name }));
    });

    // Both paths list the same character at multiple milestones. If a path no longer
    // renders its character, recover the owned reward from the two-character roster.
    const roster = window.event_girls ?? [];
    if (roster.length !== tracks.length || !tracks.every((names, index) =>
        names.length ? names.length === 1 && names[0].name === roster[index].name : roster[index].own && roster[index].name)) {
        return tracks;
    }
    return tracks.map((names, index) => names.length ? names : [roster[index]]);
}
