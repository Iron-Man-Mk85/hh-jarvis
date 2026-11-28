import { $, currentPage } from '../../game';
import { HHModule } from '../../HHModule';
import { settingHelp } from '../../settingsHelp';
import { makeActivityReloadControl, positionActivityShortcuts } from './activityReload';
import { designLabel, formatMissionCost, formatMissionTime, loadMissionSnapshot, showMissionClaim,
    showMissionGift, showMissionStart, showMissionTimer, writeMissionTiming, type MissionData, type MissionTiming } from './missionRefresh';

interface PendingMission {
    entry: HTMLElement;
    actions: HTMLElement;
    mission: MissionData;
    timing: MissionTiming;
    until: number;
    view: ReturnType<typeof showMissionTimer>;
}

const START_BUTTON = '.mission_button button[rel="mission_start"]';
const MISSIONS_CHANGED = 'The daily mission list has changed. Reload the page to update it.';

function secondsLeft(until: number) {
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export class MissionReload extends HHModule {
    private listeners?: AbortController;
    private observer?: MutationObserver;
    private sizes?: ResizeObserver;
    private shortcuts?: HTMLElement;
    private timer?: number;
    private pending?: PendingMission;
    private dailyReset?: { text: HTMLElement; until: number };
    private actionVersion = 0;
    private readonly nativeRequests = new Set<JQuery.jqXHR>();

    constructor() {
        const baseKey = 'missionReload';
        super({ name: baseKey, configSchema: {
            baseKey, default: true,
            label: settingHelp('Mission reload', 'Show Reload beside the Missions close button to refresh the timers, available missions, and rewards ready to claim.')
        } });
    }

    shouldRun() {
        return currentPage === '/activities.html';
    }

    private updateRewardsIndicator(canvas: HTMLElement) {
        $('#activities-tabs [data-tab="missions"] .collect_notif').toggle(!!canvas.querySelector('.mission_button button[rel="claim"]'));
    }

    private updateTimers(canvas: HTMLElement) {
        if (this.dailyReset) {
            const { text, until } = this.dailyReset;
            const left = secondsLeft(until);
            if (text.isConnected) text.textContent = formatMissionTime(left);
            if (!text.isConnected || !left) this.dailyReset = undefined;
        }

        const pending = this.pending;
        if (pending) {
            const { entry, actions, mission, timing, until, view } = pending;
            const left = secondsLeft(until);
            if (!view.finish.isConnected) {
                // A native Finish now or Claim action has taken ownership of this row.
                this.pending = undefined;
            } else if (!left) {
                this.pending = undefined;
                mission.state = 'claim_reward';
                timing.remaining_time = mission.remaining_time = null;
                timing.remaining_cost = mission.remaining_cost = null;
                writeMissionTiming(entry, timing);
                showMissionClaim(actions, true);
                for (const button of canvas.querySelectorAll<HTMLButtonElement>(START_BUTTON)) button.disabled = false;
                this.updateRewardsIndicator(canvas);
            } else {
                view.countdown.textContent = formatMissionTime(left);
                view.fill.style.width = `${Math.max(0, 100 * (1 - left / timing.duration))}%`;
                if (typeof hh_prices !== 'undefined' && typeof hh_prices.daily_missions_cost_per_minute === 'number') {
                    timing.remaining_cost = Math.ceil(hh_prices.daily_missions_cost_per_minute * left / 60);
                }
                if (timing.remaining_cost !== null) view.price.textContent = formatMissionCost(timing.remaining_cost);
            }
        }

        window.clearTimeout(this.timer);
        if (this.dailyReset || this.pending) this.timer = window.setTimeout(() => this.updateTimers(canvas), 1000);
    }

    private applySnapshot(canvas: HTMLElement, snapshot: Awaited<ReturnType<typeof loadMissionSnapshot>>) {
        const { missions, nextUpdate, giftAvailable } = snapshot;
        const list = canvas.querySelector<HTMLElement>('.missions_wrap');
        const entries = new Map(Array.from(list?.querySelectorAll<HTMLElement>('.mission_object[data-d]') ?? [], entry =>
            [Number(($(entry).data('d') as MissionTiming | undefined)?.id_member_mission), entry]));
        const rows = missions.map(mission => {
            const entry = entries.get(mission.id_member_mission);
            return { mission, entry, actions: entry?.querySelector<HTMLElement>('.mission_button') };
        });
        if (rows.some(({ entry, actions }) => !entry || !actions)) return MISSIONS_CHANGED;

        const now = Date.now();
        const hasPending = missions.some(mission => mission.state === 'pending' && (mission.remaining_time ?? 0) > 0);
        const previous = new Map((window.player_missions ?? []).map(mission => [mission.id_member_mission, mission]));
        this.pending = undefined;
        const top = list?.scrollTop ?? 0;
        for (const { mission, entry, actions } of rows) {
            if (!entry || !actions) continue;
            entries.delete(mission.id_member_mission);
            const { id_member_mission, duration } = mission;
            if (mission.state === 'pending' && (mission.remaining_time ?? 0) <= 0) {
                mission.state = 'claim_reward';
                mission.remaining_time = mission.remaining_cost = null;
            }
            const timing = { id_member_mission, duration, remaining_time: mission.remaining_time,
                remaining_cost: mission.remaining_cost };
            writeMissionTiming(entry, timing);
            const rewards = mission.rewards?.rewards;
            const renderRewards = window.shared?.reward?.newReward?.multipleSlot;
            const rewardArea = entry.querySelector('.mission_reward');
            if (rewards && renderRewards && rewardArea &&
                JSON.stringify(rewards) !== JSON.stringify(previous.get(id_member_mission)?.rewards?.rewards)) {
                rewardArea.innerHTML = renderRewards.call(window.shared?.reward?.newReward, rewards, 'xs');
            }
            if (mission.state === 'pending') {
                const view = showMissionTimer(actions);
                this.pending = { entry, actions, mission, timing, view, until: now + (mission.remaining_time ?? 0) * 1000 };
            } else if (mission.state === 'claim_reward') showMissionClaim(actions);
            else showMissionStart(actions, duration, hasPending);
        }
        for (const entry of entries.values()) entry.remove();
        if (list && list.scrollTop !== top) list.scrollTo({ top, behavior: 'instant' });
        const gift = missions.length ? null : showMissionGift(canvas, giftAvailable);
        window.player_missions = missions;
        window.next_update = nextUpdate;
        this.updateRewardsIndicator(canvas);

        let reset = canvas.querySelector<HTMLElement>('.new-missions-timer');
        const resetParent = gift?.querySelector(giftAvailable ? '.end-gift-timer' : 'h1') ?? canvas.querySelector('#missions_counter');
        if (!reset && resetParent) {
            reset = document.createElement('div');
            reset.className = 'new-missions-timer timer';
            const label = document.createElement('p');
            const key = gift ? (giftAvailable ? 'new_missions_msg' : 'after_gift_msg') : 'new_missions_in';
            const span = document.createElement('span');
            span.setAttribute('rel', 'expires');
            label.append(designLabel(key, 'New daily missions in'), ' ', span);
            reset.append(label);
            resetParent.prepend(reset);
        }
        const oldText = reset?.querySelector<HTMLElement>('[rel="expires"]');
        this.dailyReset = undefined;
        if (oldText && reset) {
            const text = oldText.cloneNode(false) as HTMLElement;
            reset.dataset.timeStamp = String(nextUpdate);
            oldText.replaceWith(text);
            this.dailyReset = { text, until: now + nextUpdate * 1000 };
        }
        this.updateTimers(canvas);
        window.shared?.general?.disableButtonIfNotEnoughKobans?.();
    }

    run() {
        if (this.hasRun || !this.shouldRun()) return;
        const canvas = document.querySelector<HTMLElement>('#missions');
        if (!canvas) return;

        this.listeners = new AbortController();
        const { signal } = this.listeners;
        const bar = this.shortcuts = document.createElement('div');
        bar.className = 'jarvis-activity-shortcuts jarvis-mission-shortcuts';
        const { button, status } = makeActivityReloadControl('Reload missions', async () => {
            if (this.nativeRequests.size) return 'Wait for the current mission action to finish.';
            const actionVersion = this.actionVersion;
            const isCurrent = () => !signal.aborted && canvas.isConnected && this.actionVersion === actionVersion;
            try {
                const snapshot = await loadMissionSnapshot(signal);
                if (isCurrent()) return this.applySnapshot(canvas, snapshot);
            } catch {
                if (isCurrent()) return 'Couldn’t reload missions. Try again.';
            }
        });
        bar.append(button, status);
        const mount = () => {
            if (!bar.isConnected) canvas.prepend(bar);
            positionActivityShortcuts(canvas, bar);
        };
        this.sizes = new ResizeObserver(mount);
        this.sizes.observe(canvas);
        this.observer = new MutationObserver(() => {
            if (!bar.isConnected) mount();
            // A replaced native countdown can still unlock mission starts when its old timer eventually expires.
            if (this.pending?.view.finish.isConnected) {
                for (const start of canvas.querySelectorAll<HTMLButtonElement>(`${START_BUTTON}:enabled`)) start.disabled = true;
            }
        });
        this.observer.observe(canvas, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });

        canvas.addEventListener('click', event => {
            if (event.target instanceof Element && event.target.closest('.mission_button button[rel], button[rel="claim_end_gift"]')) {
                this.actionVersion++;
            }
        }, { capture: true, signal });
        $(document).on('ajaxSend.jarvisMissionReload', (_event, xhr, options) => {
            if (typeof options.data === 'string' && /^(missions_start|missions_finish|missions_claim_reward|missions_give_gift)$/.test(
                new URLSearchParams(options.data).get('action') ?? '')) {
                this.nativeRequests.add(xhr);
                this.actionVersion++;
            }
        }).on('ajaxComplete.jarvisMissionReload', (_event, xhr) => this.nativeRequests.delete(xhr));
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) this.updateTimers(canvas);
        }, { signal });
        window.addEventListener('focus', () => this.updateTimers(canvas), { signal });
        mount();
        this.hasRun = true;
    }

    tearDown() {
        this.listeners?.abort();
        this.observer?.disconnect();
        this.sizes?.disconnect();
        $(document).off('.jarvisMissionReload');
        this.nativeRequests.clear();
        this.shortcuts?.remove();
        // Let timers already refreshed on this page reach their natural completion.
        this.hasRun = false;
    }
}
