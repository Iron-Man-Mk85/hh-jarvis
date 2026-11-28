import { $ } from '../../game';
import { fetchActivities } from './activityReload';

export interface MissionTiming {
    id_member_mission: number;
    duration: number;
    remaining_time: number | null;
    remaining_cost: number | null;
}

export interface MissionData extends MissionTiming {
    id_mission: number;
    state: 'not_started' | 'pending' | 'claim_reward';
    rewards?: { rewards: unknown[] };
}

export async function loadMissionSnapshot(signal: AbortSignal) {
    const html = await fetchActivities('missions', signal);
    const payload = html.match(/^[\t ]*var player_missions\s*=\s*(\[[^\r\n]*\]);[\t ]*$/m)?.[1];
    const nextUpdate = Number(html.match(/^[\t ]*var next_update\s*=\s*(\d+);[\t ]*$/m)?.[1]);
    const gift = html.match(/^[\t ]*var mission_gift\s*=\s*([01]|true|false);[\t ]*$/m)?.[1];
    if (!payload || !Number.isSafeInteger(nextUpdate) || !gift) throw new Error('Mission data is unavailable');
    const missions = JSON.parse(payload) as MissionData[];
    if (!Array.isArray(missions) || !missions.every(mission => mission &&
        Number.isSafeInteger(mission.id_member_mission) && Number.isSafeInteger(mission.id_mission) &&
        Number.isFinite(mission.duration) && mission.duration > 0 &&
        (mission.state === 'not_started' || mission.state === 'claim_reward' ||
            (mission.state === 'pending' && typeof mission.remaining_time === 'number' && Number.isFinite(mission.remaining_time)))) ||
        missions.filter(mission => mission.state === 'pending').length > 1 ||
        new Set(missions.map(mission => mission.id_member_mission)).size !== missions.length) {
        throw new Error('Mission data has changed');
    }
    return { missions, nextUpdate, giftAvailable: gift === '1' || gift === 'true' };
}

export function designLabel(key: string, fallback: string) {
    return (typeof GT !== 'undefined' && GT?.design?.[key]) || fallback;
}

export function formatMissionTime(seconds: number) {
    return window.shared?.timer?.format_time_short?.(seconds) || `${seconds}s`;
}

export function formatMissionCost(cost: number) {
    return typeof number_format_lang === 'function' ? number_format_lang(cost) : String(cost);
}

export function writeMissionTiming(entry: HTMLElement, data: MissionTiming) {
    $(entry).data('d', data);
    entry.setAttribute('data-d', JSON.stringify(data));
}

function missionButton(action: string, classes: string, text: string) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = classes;
    button.setAttribute('rel', action);
    button.textContent = text;
    return button;
}

export function showMissionClaim(actions: HTMLElement, keepFinish = false) {
    if (!actions.querySelector('button[rel="claim"]')) {
        const claim = missionButton('claim', 'purple_button_L button_glow', designLabel('missions_claim', 'Claim Reward'));
        if (keepFinish) {
            for (const child of actions.children) (child as HTMLElement).style.display = 'none';
            actions.append(claim);
        } else actions.replaceChildren(claim);
    }
    actions.classList.remove('mission-in-progress');
}

export function showMissionStart(actions: HTMLElement, duration: number, busy: boolean) {
    let start = actions.querySelector<HTMLButtonElement>('button[rel="mission_start"]');
    if (!start) {
        const label = document.createElement('span');
        label.className = 'duration';
        start = missionButton('mission_start', 'blue_button_L', designLabel('Accept', 'Accept'));
        actions.replaceChildren(label, start);
    }
    const label = actions.querySelector('.duration');
    if (label) label.textContent = formatMissionTime(duration);
    start.disabled = busy;
    actions.classList.remove('mission-in-progress');
}

export function showMissionTimer(actions: HTMLElement) {
    const bar = document.createElement('div');
    bar.className = 'hh_bar finish_in_bar';
    const track = document.createElement('div');
    track.className = 'backbar';
    const fill = document.createElement('div');
    fill.className = 'frontbar bluebar';
    track.append(fill);
    const text = document.createElement('div');
    text.className = 'text';
    const countdown = document.createElement('span');
    text.append(designLabel('complete_in', 'Complete in:'), ' ', countdown);
    bar.append(track, text);

    const finish = missionButton('finish', 'orange_button_L', designLabel('missions_finish', 'Finish now'));
    const cost = document.createElement('div');
    const currency = document.createElement('span');
    currency.className = 'hard_currency_icn';
    const price = document.createElement('span');
    price.className = 'price';
    cost.append(currency, price);
    finish.append(cost);
    // The native timer may still be ticking on its old span. Replacing only the controls keeps the game's delegated actions.
    actions.replaceChildren(bar, finish);
    actions.classList.add('mission-in-progress');
    return { countdown, fill, finish, price };
}

export function showMissionGift(canvas: HTMLElement, available: boolean) {
    let panel = canvas.querySelector<HTMLElement>(available ? ':scope > .end_gift' : ':scope > .after_gift');
    if (panel) return panel;

    canvas.querySelectorAll(':scope > .end_gift, :scope > .after_gift, :scope > #missions_counter, :scope > .missions_wrap')
        .forEach(element => element.remove());
    panel = document.createElement('div');
    panel.className = available ? 'end_gift' : 'after_gift';
    const heading = document.createElement('h1');
    panel.append(heading);
    if (available) {
        heading.textContent = designLabel('finished_missions_header', 'Daily missions complete');
        const description = document.createElement('p');
        description.textContent = designLabel('finished_missions_msg', 'Your daily mission reward is available.');
        const gift = missionButton('claim_end_gift', '', designLabel('finished_missions_present', 'Claim Reward'));
        panel.append(description);
        if (typeof IMAGES_URL === 'string') {
            const image = document.createElement('img');
            image.src = `${IMAGES_URL}/missions_present.png`;
            image.alt = '';
            panel.append(image);
        }
        const timer = document.createElement('p');
        timer.className = 'end-gift-timer timer-box';
        panel.append(gift, timer);
    } else {
        const home = document.createElement('a');
        home.href = window.shared?.general?.getDocumentHref?.('/home.html') ?? '/home.html';
        home.className = 'blue_button_L';
        home.textContent = designLabel('town_button', 'Back to town');
        panel.append(home);
    }
    canvas.append(panel);
    return panel;
}
