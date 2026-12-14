import { HHModule } from '../../HHModule';
import { $, currentPage } from '../../game';
import { settingHelp } from '../../settingsHelp';
import { boosterStatusKey, readLeagueBoosters } from './leagueBoosterStatus';
import { leaguePage } from './leagueRefreshData';
import css from './leagueBoosterWarning.css';

const warningDuration = 60_000;
const preview = USERSCRIPT_CHANNEL === 'Dev';
const boosterEvents = 'boosters:equipped.jarvisLeagueBoosterWarning boosters:updated-mythic.jarvisLeagueBoosterWarning';

export class LeagueBoosterWarning extends HHModule {
    private active?: AbortController;

    constructor() {
        const baseKey = 'leagueBoosterWarning';
        const configSchema = {
            baseKey,
            default: true,
            label: settingHelp('Booster warning', preview
                ? 'Preview the red outline continuously in Leagues.'
                : 'Pulse a red outline in Leagues when a timed booster has a minute left or a League mythic has one charge left.')
        };
        super({ name: baseKey, configSchema });
    }

    shouldRun() {
        return currentPage === leaguePage || currentPage === '/leagues-pre-battle.html' || currentPage === '/league-battle.html';
    }

    run() {
        if (this.hasRun || !this.shouldRun()) return;

        this.hasRun = true;
        const { signal } = this.active = new AbortController();
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);

        const outline = document.createElement('div');
        outline.className = 'jarvis-league-booster-warning';
        outline.setAttribute('aria-hidden', 'true');

        // The game publishes its clock at page load. Anchor it to the navigation response,
        // then use wall time so background throttling and system sleep don't pause expiry.
        const serverTime = Number(window.server_now_ts) * 1000;
        const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const clockOffset = serverTime > 0 && navigation?.responseStart
            ? serverTime - (performance.timeOrigin + navigation.responseStart) : 0;
        let boosters = readLeagueBoosters();
        let timer = 0;

        const render = () => {
            clearTimeout(timer);
            const now = Date.now() + clockOffset;
            let warn = preview || boosters.lastCharge;
            let next = Infinity;
            for (const expiry of boosters.expirations) {
                const remaining = expiry - now;
                if (remaining <= 0) continue;
                if (remaining <= warningDuration) {
                    warn = true;
                    next = Math.min(next, remaining);
                } else {
                    next = Math.min(next, remaining - warningDuration);
                }
            }
            if (warn && !outline.isConnected) document.documentElement.append(outline);
            if (!warn) outline.remove();
            if (Number.isFinite(next)) timer = window.setTimeout(render, Math.min(next, 2_147_483_647));
        };
        const refresh = () => {
            boosters = readLeagueBoosters();
            render();
        };

        // HH++ updates the count after successful League battles and shares it between tabs.
        $(document).on(boosterEvents, refresh);
        window.addEventListener('storage', event => {
            if (event.key === boosterStatusKey || event.key === null) refresh();
        }, { signal });
        window.addEventListener('pageshow', refresh, { signal });
        document.addEventListener('visibilitychange', refresh, { signal });
        signal.addEventListener('abort', () => {
            clearTimeout(timer);
            $(document).off(boosterEvents, refresh);
            outline.remove();
            style.remove();
        }, { once: true });
        render();
    }

    tearDown() {
        this.active?.abort();
        this.active = undefined;
        this.hasRun = false;
    }
}
