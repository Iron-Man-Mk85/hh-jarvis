import { HHModule } from '../../HHModule';
import { $, currentPage } from '../../game';
import { settingHelp } from '../../settingsHelp';
import { LS_CONFIG_NAME, lsGet, lsSet } from '../../storage';
import { boosterStatusKey, readLeagueBoosters } from './leagueBoosterStatus';
import { leaguePage } from './leagueRefreshData';
import css from './leagueBoosterWarning.css';

const baseKey = 'leagueBoosterWarning';
const timedThreshold = { key: 'LeagueBoosterWarningMinutes', label: 'Timed (minutes)', defaultValue: 1 };
const mythicThreshold = { key: 'LeagueBoosterWarningCharges', label: 'Mythic (charges)', defaultValue: 3 };
const thresholds = [timedThreshold, mythicThreshold];
const boosterEvents = 'boosters:equipped.jarvisLeagueBoosterWarning boosters:updated-mythic.jarvisLeagueBoosterWarning';

function validThreshold(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function readThreshold({ key, defaultValue }: typeof timedThreshold) {
    try {
        const saved = lsGet(key);
        if (validThreshold(saved)) return saved;
    } catch {
        // Use the default if the stored preference cannot be read.
    }
    return defaultValue;
}

export function installLeagueBoosterWarningSettings() {
    if (currentPage !== '/home.html') return;

    const selector = `.group-panel[rel="JARVIS"] .config-setting[rel="JARVIS_${baseKey}"]`;
    window.HHPlusPlus.Helpers.doWhenSelectorAvailable(selector, () => {
        const card = document.querySelector(selector);
        if (!card || card.querySelector('.jarvis-booster-warning-settings')) return;

        const settings = document.createElement('div');
        settings.className = 'sub-settings jarvis-booster-warning-settings';
        for (const threshold of thresholds) {
            const label = document.createElement('label');
            const title = document.createElement('span');
            title.textContent = threshold.label;
            const input = document.createElement('input');
            input.type = 'number';
            input.min = '1';
            input.step = '1';
            input.value = String(readThreshold(threshold));
            input.addEventListener('change', () => {
                try {
                    if (validThreshold(input.valueAsNumber)) lsSet(threshold.key, input.valueAsNumber);
                } catch {
                    alert('Jarvis could not save your booster warning setting.');
                }
                input.value = String(readThreshold(threshold));
            });
            input.addEventListener('keydown', event => {
                event.stopPropagation();
                if (event.key === 'Enter') {
                    event.preventDefault();
                    input.blur();
                }
            });
            label.append(title, input);
            settings.append(label);
        }

        const refresh = () => { settings.hidden = !card.classList.contains('enabled'); };
        refresh();
        new MutationObserver(refresh).observe(card, { attributeFilter: ['class'] });
        card.append(settings);
    });
}

export class LeagueBoosterWarning extends HHModule {
    private active?: AbortController;

    constructor() {
        const configSchema = {
            baseKey,
            default: true,
            label: settingHelp('Booster warning', 'Pulse a red outline in Leagues when a timed booster, including legendary, or a League mythic reaches the remaining minutes or charges you set below.')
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
        let timer = 0;

        const render = () => {
            clearTimeout(timer);
            const now = Date.now() + clockOffset;
            const warningDuration = readThreshold(timedThreshold) * 60_000;
            const warningCharges = readThreshold(mythicThreshold);
            const { expirations, mythicCharges } = readLeagueBoosters();
            let warn = mythicCharges.some(charges => charges <= warningCharges);
            let next = Infinity;
            for (const expiry of expirations) {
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
        // HH++ updates the count after successful League battles and shares it between tabs.
        $(document).on(boosterEvents, render);
        window.addEventListener('storage', event => {
            if (event.key === boosterStatusKey || event.key === null ||
                thresholds.some(({ key }) => event.key === LS_CONFIG_NAME + key)) render();
        }, { signal });
        window.addEventListener('pageshow', render, { signal });
        document.addEventListener('visibilitychange', render, { signal });
        signal.addEventListener('abort', () => {
            clearTimeout(timer);
            $(document).off(boosterEvents, render);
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
