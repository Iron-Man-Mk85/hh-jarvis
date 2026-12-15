export interface RewardControlPosition {
    host: HTMLElement;
    anchor?: HTMLElement | null;
    side?: 'above' | 'below' | 'right' | 'top-left';
    leftAligned?: boolean;
}

export const seasonRewardControls = '#seasons_tab_container .seasons_controls_holder';
export const eventTabControls = '#events .nc-panel-header .events-list';
export const pathPassRewardCards = '.potions-paths-second-row .girl-preview';

export function getRewardCardControlPosition(host: HTMLElement, side: 'above' | 'below'): RewardControlPosition {
    const shards = host.querySelector<HTMLElement>(':scope > .shards_bar_wrapper');
    const bar = shards?.querySelector<HTMLElement>('.shards_bar_wrapper');
    return { host, anchor: bar ?? shards, side };
}

export function getSeasonRewardControlPosition(host: HTMLElement): RewardControlPosition {
    const combatLink = host.querySelector<HTMLElement>('a[href*="/season-arena.html"]');
    const anchor = combatLink?.querySelector<HTMLElement>('.blue_button_L') ?? combatLink;
    return { host, anchor, side: 'right' };
}

export function getEventRewardControlPosition(host: HTMLElement): RewardControlPosition {
    const anchor = host.querySelector<HTMLElement>('.nc-event-reward-container.selected .nc-events-prize-locations-container');
    return { host, anchor, side: 'above', leftAligned: true };
}

export function positionRewardControl(button: HTMLButtonElement, { host, anchor, side, leftAligned }: RewardControlPosition) {
    button.toggleAttribute('data-jarvis-art-anchor', Boolean(anchor));
    button.toggleAttribute('data-jarvis-art-above', side === 'above');
    button.toggleAttribute('data-jarvis-art-beside', side === 'right');
    button.toggleAttribute('data-jarvis-art-top-left', side === 'top-left');
    if (!anchor) return;
    const box = host.getBoundingClientRect();
    const edge = anchor.getBoundingClientRect();
    if (!box.width || !box.height || !edge.width) return;
    const beside = side === 'right';
    const topLeft = side === 'top-left';
    const anchorX = beside ? edge.right : edge.left + edge.width * (topLeft ? 0 : leftAligned ? .33 : .5);
    const anchorY = beside ? edge.top + edge.height / 2 : side === 'above' || topLeft ? edge.top : edge.bottom;
    const x = (anchorX - box.left) * host.clientWidth / box.width;
    const y = (anchorY - box.top) * host.clientHeight / box.height;
    button.style.setProperty('--jarvis-art-launcher-x', `${x + (beside || topLeft ? 6 : 0)}px`);
    button.style.setProperty('--jarvis-art-launcher-y', `${y + (beside ? 0 : side === 'above' ? -4 : 4)}px`);
}
