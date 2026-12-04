import { $, currentPage } from '../../game';
import { HHModule } from '../../HHModule';
import { settingHelp } from '../../settingsHelp';
import { leagueId, leaguePage, leagueRowId, leagueRowsSelector, loadLeague, mergeLeagueOpponent } from './leagueRefreshData';
import { updateLeagueRow } from './leagueRefreshView';
import { hasLeagueSimulation, leagueSimulationWasRedrawn, loadLeagueSimulation, showLeagueSimulation } from './leagueSimulationFrame';
import type { LeagueSimulationSnapshot } from './leagueSimulationFrame';

const powerSelector = '.league_opponent .average-lvl:has(.team-total-power)';
const visible = (element: HTMLElement) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });

function hasCompactLeagueStyle() {
    // Several QoL injects its compact rules as a stylesheet and adds no layout class.
    return Array.from(document.head.querySelectorAll('style')).some(style => {
        const css = style.textContent ?? '';
        return /#leagues\s*>\s*\.page-title\b/.test(css) && css.includes('.league_tier_progress') &&
            css.includes('#league_filter') && css.includes('.league_table.player-row-pinned');
    });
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
            label: settingHelp('League reload', 'Refresh visible opponents and the Sim v4 table, or update the open opponent’s row and card.')
        } });
    }

    shouldRun() {
        return currentPage === leaguePage;
    }

    run() {
        if (this.hasRun || !this.shouldRun()) return;
        const league = document.getElementById('leagues');
        if (!league) return;
        this.hasRun = true;
        const { signal } = this.active = new AbortController();
        const all = reloadControl('Reload visible league opponents', 'all', () => void reload(false));
        const one = reloadControl('Reload this opponent', 'one', () => void reload(true));
        const rows = () => Array.from(league.querySelectorAll<HTMLElement>(leagueRowsSelector));
        const selected = () => league.querySelector<HTMLElement>(`${leagueRowsSelector}.selected`);
        const challengeRequests = new Set<JQueryXHR>();
        let challengeRevision = 0;
        let busy = false;
        let statusTimer = 0;
        let simulation: LeagueSimulationSnapshot | undefined;
        let simulationRedraw = 0;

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
            const hasRows = !!league.querySelector(leagueRowsSelector);
            const title = league.querySelector(':scope > .page-title');
            const filter = league.querySelector<HTMLElement>('#league_filter');
            const compactFilter = hasRows && title && filter && getComputedStyle(title).display === 'none' &&
                hasCompactLeagueStyle() ? filter : null;
            all.control.classList.toggle('jarvis-league-reload-compact', !!compactFilter);
            if (compactFilter) {
                if (all.control.nextElementSibling !== compactFilter) compactFilter.before(all.control);
                all.control.style.setProperty('--jarvis-filter-left', `${compactFilter.offsetLeft}px`);
                all.control.style.setProperty('--jarvis-filter-center', `${compactFilter.offsetTop + compactFilter.offsetHeight / 2}px`);
            } else if (title && hasRows) {
                if (all.control.parentElement !== title) title.append(all.control);
            } else all.control.remove();

            const row = selected();
            const power = league.querySelector(powerSelector);
            if (power && row) {
                if (one.control.parentElement !== power) power.prepend(one.control);
                const id = leagueRowId(row);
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
            const id = leagueRowId(selected() ?? league);
            if (single && !/^\d+$/.test(id)) return;
            const targets = new Set(single ? [id] : rows().filter(visible).map(leagueRowId).filter(Boolean));
            if (!targets.size) {
                showResult(target, 'No opponents are visible.');
                return;
            }

            busy = true;
            target.button.setAttribute('aria-busy', 'true');
            const revision = challengeRevision;
            try {
                const refreshSimulation = !single && hasLeagueSimulation(league);
                const frame = refreshSimulation ? await loadLeagueSimulation(signal).catch(() => undefined) : undefined;
                if (signal.aborted) return;
                const snapshots = frame?.opponents ?? await loadLeague(targets, signal);

                if (signal.aborted) return;
                if (revision !== challengeRevision || battlePending()) {
                    showResult(target, 'A challenge was started. Try reloading again.');
                    return;
                }

                let missed = false;
                const refreshed = new Set<string>();
                const roster = new Map((window.opponents_list ?? []).map(opponent => [leagueId(opponent), opponent]));
                for (const row of rows()) {
                    const opponentId = leagueRowId(row);
                    if (!targets.has(opponentId) || (!single && !visible(row))) continue;
                    const opponent = roster.get(opponentId);
                    const snapshot = snapshots.get(opponentId);
                    if (!opponent?.player || !snapshot) {
                        missed = true;
                        continue;
                    }
                    const boostersChanged = Array.isArray(snapshot.boosters) &&
                        JSON.stringify(opponent.boosters) !== JSON.stringify(snapshot.boosters);
                    // Other scripts capture roster and player references, so patch those objects in place.
                    mergeLeagueOpponent(opponent, snapshot);
                    const sim = opponent.sim;
                    if (sim?.forSim) {
                        const { playerTeam, mythicBoosterMultiplier, hasAssumptions } = snapshot.sim?.forSim ?? sim.forSim;
                        // Sim v4 rebuilds its card result and tooltips when the matchup has no cached result.
                        sim.forSim = { playerTeam, opponentTeam: opponent.player.team, mythicBoosterMultiplier, hasAssumptions };
                    }
                    updateLeagueRow(row, opponent, boostersChanged);
                    refreshed.add(opponentId);
                }

                if (frame) {
                    simulation = frame;
                    showLeagueSimulation(league, frame);
                }
                const current = selected();
                const card = league.querySelector<HTMLElement>(powerSelector);
                if (current && card && visible(card) && refreshed.has(leagueRowId(current))) {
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
                else if (frame) showResult(target, 'Sim predictions refreshed', true);
                else if (refreshSimulation) showResult(target, 'Opponents refreshed. Sim predictions couldn’t be refreshed.');
                else showResult(target, 'Refreshed', true);
            } catch {
                if (!signal.aborted && (!single || one.control.dataset.opponent === id)) showResult(target,
                    single ? 'Couldn’t reload this opponent.' : 'Couldn’t reload the opponents.');
            } finally {
                target.button.removeAttribute('aria-busy');
                busy = false;
            }
        };

        const mountTargets = '.body-row, .player_team_block, .league_table, #league_filter, .page-title';
        this.observer = new MutationObserver(records => {
            if (simulation && !simulationRedraw && records.some(leagueSimulationWasRedrawn)) {
                simulationRedraw = requestAnimationFrame(() => {
                    simulationRedraw = 0;
                    if (simulation) showLeagueSimulation(league, simulation);
                });
            }
            if (records.some(record => record.target === document.head || record.target instanceof HTMLStyleElement ||
                [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element &&
                    (node.matches(mountTargets) || node.querySelector(mountTargets))))) mount();
        });
        this.observer.observe(league, { childList: true, subtree: true });
        this.observer.observe(document.head, { childList: true, subtree: true });
        window.addEventListener('resize', mount, { signal });
        signal.addEventListener('abort', () => {
            clearTimeout(statusTimer);
            cancelAnimationFrame(simulationRedraw);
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
