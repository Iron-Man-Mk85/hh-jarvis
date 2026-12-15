import { currentPage } from '../../game';
import type { EventReward, EventRewardSource } from '../../game-types';
import { eventTabControls, getSeasonRewardControlPosition, pathPassRewardCards, seasonRewardControls, type RewardControlPosition } from '../art-preview/rewardControlPosition';
import { getPathRewardTiers, isPathOfAttraction } from './pathOfAttraction';
import { getDoublePenetrationRewardTracks, getDoublePenetrationTitle, isDoublePenetration } from './doublePenetration';

type SourceForReward = (reward: EventReward, id: string) => string;
interface ExportRule {
    source?: SourceForReward;
    orderSources?: (left: string, right: string) => number;
}

interface TitledEventLayout {
    matches(): boolean;
    root: string;
    controls: string;
    getPosition?(host: HTMLElement): RewardControlPosition;
    getEventName(): string | undefined;
    getRewardRows(): EventReward[][][];
}

function getSeasonTitle() {
    const title = document.querySelector('#seasons_tab_container #seasons_tab_title');
    if (!title) return undefined;
    // Other scripts append a Stats control to the title. The game's title is the direct text.
    return [...title.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(' ');
}

const titledEventLayouts: TitledEventLayout[] = [{
    matches: () => currentPage === '/season.html',
    root: '#seasons_tab_container',
    controls: seasonRewardControls,
    getPosition: getSeasonRewardControlPosition,
    getEventName: getSeasonTitle,
    getRewardRows: () => (window.seasons_girls ?? []).map(reward => [[reward]])
}, {
    matches: () => currentPage === '/event.html' && isPathOfAttraction(),
    root: '#events',
    controls: eventTabControls,
    getEventName: () => window.event_data?.path_of_attraction?.name,
    getRewardRows: () => getPathRewardTiers({ includeOwned: true }).map(({ free, paid }) => [free, paid])
}, {
    matches: () => currentPage === '/event.html' && isDoublePenetration(),
    root: '#events',
    controls: eventTabControls,
    getEventName: getDoublePenetrationTitle,
    getRewardRows: () => [getDoublePenetrationRewardTracks()]
}];

export function getTitledEventLayout() {
    return titledEventLayouts.find(layout => layout.matches());
}

export const pathPassPanelIds = new Map([
    ['/path-of-valor.html', 'pov_tab_container'],
    ['/path-of-glory.html', 'pog_tab_container']
]);

export function getPathPassRewardRows(panel: HTMLElement): EventReward[][][] {
    const rewards = ['left_side', 'right_side'].map(side => {
        const card = panel.querySelector(`${pathPassRewardCards}.${side}`);
        const id = card?.getAttribute('girl-id');
        const reward = id && window.path_girls?.find(reward => String(reward.id_girl) === id);
        const name = (reward && reward.name) || card?.querySelector('.shards[name]')?.getAttribute('name') ||
            card?.querySelector('.girl_name_wrap')?.textContent || undefined;
        return [{ name }];
    });
    return [rewards];
}

const rules = new Map<string, ExportRule>([
    ['event', { source: (reward, id) => currentSource(reward, 'event', id), orderSources: compareRegularEventSources }],
    ['mythic_event', { source: (reward, id) => currentSource(reward, 'mythic_event', id) }],
    ['cumback_contest', {}],
    ['crazy_cumback_contest', {}]
]);

export function getEventExportRule(identifier: string) {
    const match = identifier.match(/^([a-z_]+)_(\d+)$/);
    if (!match) return null;
    const [, kind, id] = match;
    const rule = rules.get(kind);
    return rule ? { id, ...rule } : null;
}

const nightClub = 'Night-Club';

function sourceOrder(label: string) {
    if (label === 'Daily Missions') return 0;
    if (label.startsWith('Villain #')) return 1;
    if (label === nightClub) return 2;
    return 3;
}

function compareRegularEventSources(left: string, right: string) {
    const order = sourceOrder(left);
    const groupDifference = order - sourceOrder(right);
    if (groupDifference || order !== 1) return groupDifference;
    const opponentId = (label: string) => Number(label.match(/^Villain #(\d+)/)?.[1]);
    return opponentId(left) - opponentId(right);
}

function formatSource(source: EventRewardSource): string {
    switch (source.name) {
        case 'event_dm': return 'Daily Missions';
        case 'pachinko_event':
        case 'pachinko_epic': return nightClub;
        case 'event_troll':
        case 'event_champion_girl': {
            const href = source.anchor_source?.url;
            if (!href || !URL.canParse(href, location.origin)) return '';
            const url = new URL(href, location.origin);
            const villain = source.name === 'event_troll';
            const id = villain && url.pathname === '/troll-pre-battle.html'
                ? url.searchParams.get('id_opponent')
                : !villain ? url.pathname.match(/^\/champions\/(\d+)\/?$/)?.[1] : null;
            if (!id || !/^\d+$/.test(id)) return '';

            const sentence = document.createElement('template');
            sentence.innerHTML = source.sentence ?? '';
            const name = sentence.content.querySelector('i')?.textContent?.replace(/\s+/g, ' ').trim();
            return name ? `${villain ? 'Villain' : 'Champion'} #${id} ${name}` : '';
        }
        default: return '';
    }
}

function currentSource(reward: EventReward, kind: string, id: string) {
    const isCurrent = (source: EventRewardSource) =>
        String(source.group?.id) === id && (source.group?.name === kind ||
            (kind === 'event' && source.group?.name === 'champion' && source.name === 'event_champion_girl'));
    const primary = reward.source;
    const primaryLabel = primary && isCurrent(primary) ? formatSource(primary) : '';
    if (primaryLabel && (kind !== 'event' || primaryLabel !== nightClub)) return primaryLabel;

    const sources = Object.values(reward.source_list ?? {}).flatMap(list => list ?? []).filter(isCurrent);
    const labels = new Set(sources.map(formatSource));
    if (primaryLabel) labels.add(primaryLabel);
    if (kind === 'event') {
        // A villain or champion reward may also be in the current Night-Club pool.
        if (labels.size > 1) labels.delete(nightClub);
        if (!labels.size && primary?.name === 'pachinko_epic') return nightClub;
    }
    return labels.size === 1 ? [...labels][0] : '';
}
