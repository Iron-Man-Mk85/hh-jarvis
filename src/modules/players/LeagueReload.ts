import { $, currentPage } from '../../game';
import { HHModule } from '../../HHModule';
import { settingHelp } from '../../settingsHelp';
import { leagueId, loadLeague, loadLeagueOpponent, mergeLeagueOpponent } from './leagueRefreshData';
import { boosterSignature, updateLeagueRow } from './leagueRefreshView';

const rowsSelector = '.league_table .body-row:not(.player-row)';
const powerSelector = '.league_opponent .average-lvl:has(.team-total-power)';
const visible = (element: HTMLElement) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });

function rowId(row: Element) {
    return row.querySelector('.nickname[id-member]')?.getAttribute('id-member') ?? '';
}

function reloadControl(label: string, kind: 'all' | 'one', reload: () => void) {
    const control = document.createElement('span');
    control.className = `jarvis-league-reload jarvis-league-reload-${kind}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'blue_button_L';
    button.title = label;
    button.setAttribute('aria-label', label);
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '↻';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    button.append(icon);
    control.append(button, status);
    button.addEventListener('click', event => {
        event.stopPropagation();
        reload();
    });
    return { control, button, status };
}

export class LeagueReload extends HHModule {
    private active?: AbortController;
    private observer?: MutationObserver;

    constructor() {
        const baseKey = 'leagueReload';
        super({ name: baseKey, configSchema: {
            baseKey,
            default: true,
            label: settingHelp('League reload', 'Refresh opponents shown in the league table or reload the open opponent from beside Total Power.')
        } });
    }

    shouldRun() {
        return currentPage === '/leagues.html';
    }

    run() {
        if (this.hasRun || !this.shouldRun()) return;
        const league = document.getElementById('leagues');
        if (!league) return;
        this.hasRun = true;
        const { signal } = this.active = new AbortController();
        const all = reloadControl('Reload visible league opponents', 'all', () => void reload(false));
        const one = reloadControl('Reload this opponent', 'one', () => void reload(true));
        const rows = () => Array.from(league.querySelectorAll<HTMLElement>(rowsSelector));
        const selected = () => league.querySelector<HTMLElement>(`${rowsSelector}.selected`);
        const challengeRequests = new Set<JQueryXHR>();
        let challengeRevision = 0;
        let busy = false;
        let statusTimer = 0;

        $(document).on('ajaxSend.jarvisLeagueReload', (_event, xhr, options) => {
            const url = new URL(options.url ?? location.href, location.href);
            if (url.origin !== location.origin ||
                (url.pathname !== '/leagues-pre-battle.html' &&
                    !/(?:^|&)action=do_battles_leagues(?:&|$)/.test(String(options.data)))) return;
            challengeRequests.add(xhr);
            challengeRevision++;
        }).on('ajaxComplete.jarvisLeagueReload', (_event, xhr) => challengeRequests.delete(xhr));
        const battlePending = () => challengeRequests.size > 0 ||
            (!!league.querySelector('.league_opponent .league-single-battle-button[disabled]') &&
                !!selected()?.querySelector('[column="can_fight"] a'));

        const mount = () => {
            const hasRows = !!league.querySelector(rowsSelector);
            const title = league.querySelector('.page-title');
            if (title && hasRows && all.control.parentElement !== title) title.append(all.control);
            if (!hasRows) all.control.remove();

            const row = selected();
            const power = league.querySelector(powerSelector);
            if (power && row) {
                if (one.control.parentElement !== power) power.prepend(one.control);
                const id = rowId(row);
                if (one.control.dataset.opponent !== id) {
                    one.control.dataset.opponent = id;
                    one.status.textContent = '';
                    delete one.control.dataset.result;
                }
            } else one.control.remove();
        };
        const showResult = (target: typeof one, message: string, success = false) => {
            target.control.dataset.result = success ? 'success' : 'error';
            target.status.textContent = message;
            statusTimer = window.setTimeout(() => {
                target.status.textContent = '';
                delete target.control.dataset.result;
            }, success ? 1800 : 5000);
        };

        const reload = async (single: boolean) => {
            if (busy || signal.aborted) return;
            const target = single ? one : all;
            clearTimeout(statusTimer);
            for (const { control, status } of [all, one]) {
                status.textContent = '';
                delete control.dataset.result;
            }
            if (battlePending()) {
                showResult(target, 'Wait for the challenge to finish.');
                return;
            }
            const id = rowId(selected() ?? league);
            if (single && !/^\d+$/.test(id)) return;
            const targets = new Set(single ? [id] : rows().filter(visible).map(rowId).filter(Boolean));
            if (!targets.size) {
                showResult(target, 'No opponents are visible.');
                return;
            }

            busy = true;
            target.button.setAttribute('aria-busy', 'true');
            const revision = challengeRevision;
            const selectedOpponent = window.opponents_list?.find(opponent => leagueId(opponent) === id);
            const history = selectedOpponent?.match_history?.[id];
            // The game redirects pre-battle requests for opponents with no challenges left.
            const completed = Array.isArray(history) && history.length > 0 && history.every(Boolean);
            try {
                const snapshots = single && !completed
                    ? new Map([[id, await loadLeagueOpponent(id, signal)]])
                    : await loadLeague(signal);

                if (signal.aborted) return;
                if (revision !== challengeRevision || battlePending()) {
                    showResult(target, 'A challenge was started. Try reloading again.');
                    return;
                }

                let missed = false;
                const refreshed = new Set<string>();
                const roster = new Map((window.opponents_list ?? []).map(opponent => [leagueId(opponent), opponent]));
                for (const row of rows()) {
                    const opponentId = rowId(row);
                    if (!targets.has(opponentId) || (!single && !visible(row))) continue;
                    const opponent = roster.get(opponentId);
                    const snapshot = snapshots.get(opponentId);
                    if (!opponent?.player || !snapshot) {
                        missed = true;
                        continue;
                    }
                    const boostersBefore = boosterSignature(opponent.boosters);
                    // Other scripts capture roster and player references, so patch those objects in place.
                    mergeLeagueOpponent(opponent, snapshot);
                    updateLeagueRow(row, opponent, boostersBefore !== boosterSignature(opponent.boosters));
                    refreshed.add(opponentId);
                }

                const current = selected();
                const card = league.querySelector<HTMLElement>(powerSelector);
                if (current && card && visible(card) && refreshed.has(rowId(current))) {
                    const focused = document.activeElement === one.button;
                    // Leagues++ redraws its card and simulator output on row selection.
                    // League Tracker uses the rank cell for marks.
                    current.querySelector<HTMLElement>('[column="boosters"]')?.click();
                    mount();
                    if (focused && one.button.isConnected) one.button.focus({ preventScroll: true });
                }

                if (single && one.control.dataset.opponent !== id) return;
                if (!refreshed.size) showResult(target, single ? 'Couldn’t reload this opponent.' : 'Couldn’t reload the opponents.');
                else if (missed) showResult(target, 'Some opponents couldn’t be reloaded.');
                else showResult(target, 'Refreshed', true);
            } catch {
                if (!signal.aborted && (!single || one.control.dataset.opponent === id)) showResult(target,
                    single ? 'Couldn’t reload this opponent.' : 'Couldn’t reload the opponents.');
            } finally {
                target.button.removeAttribute('aria-busy');
                busy = false;
            }
        };

        this.observer = new MutationObserver(records => {
            if (records.some(record => Array.from(record.addedNodes).some(node => node instanceof Element &&
                (node.matches('.body-row, .player_team_block, .league_table') ||
                    node.querySelector('.body-row, .player_team_block'))))) mount();
        });
        this.observer.observe(league, { childList: true, subtree: true });
        signal.addEventListener('abort', () => {
            clearTimeout(statusTimer);
            $(document).off('.jarvisLeagueReload');
            all.control.remove();
            one.control.remove();
        }, { once: true });
        mount();
    }

    tearDown() {
        this.observer?.disconnect();
        this.observer = undefined;
        this.active?.abort();
        this.active = undefined;
        this.hasRun = false;
    }
}
