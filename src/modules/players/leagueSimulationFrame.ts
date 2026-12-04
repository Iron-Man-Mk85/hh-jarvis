import type { LeagueOpponent } from '../../game-types';
import { hasLeagueTeam, leagueId, leaguePage, leaguePageUrl, leagueRowId, leagueRowsSelector } from './leagueRefreshData';

const frameParam = '_jarvis_league_sim';
const predictionSelector = '[column="power"] .sim-column';
const simHeaderSelector = '.head-column[column="power"] > span';
const challengeHeaderSelector = '.head-column[column="match_history_sorting"] > span';

export function isLeagueSimulationFrame() {
    return window.parent !== window && location.pathname === leaguePage && new URLSearchParams(location.search).has(frameParam);
}

function simulationHeaders(root: ParentNode) {
    const average = root.querySelector(simHeaderSelector)?.getAttribute('tooltip');
    const expected = root.querySelector(challengeHeaderSelector)?.getAttribute('tooltip');
    if (average?.includes('Average:') && expected?.includes('Score expected:')) return { average, expected };
}

export function hasLeagueSimulation(root: ParentNode) {
    return typeof window.HHBattleSimulator?.simulateFromTeams === 'function' &&
        !!root.querySelector(predictionSelector) && !!simulationHeaders(root);
}

function opponentSnapshot(opponent: LeagueOpponent): LeagueOpponent {
    const { player, place, change, country, country_text, player_league_points, boosters, match_history, power } = opponent;
    const { playerTeam, mythicBoosterMultiplier, hasAssumptions } = opponent.sim?.forSim ?? {};
    // Keep only data consumed by the parent page. Simulator results and listeners belong to the child.
    return structuredClone({
        player, place, change, country, country_text, player_league_points, boosters, match_history, power,
        sim: playerTeam ? { forSim: { playerTeam, mythicBoosterMultiplier, hasAssumptions } } : undefined
    });
}

export interface LeagueSimulationSnapshot {
    revision: string;
    headers: NonNullable<ReturnType<typeof simulationHeaders>>;
    opponents: ReadonlyMap<string, LeagueOpponent>;
    predictions: ReadonlyMap<string, Element>;
}

function readSimulationFrame(frame: HTMLIFrameElement, url: URL, rosterIds: ReadonlySet<string>, revision: string) {
    const page = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!page || !doc || page.location.origin !== url.origin || page.location.pathname !== leaguePage ||
        typeof page.HHBattleSimulator?.simulateFromTeams !== 'function') return;

    const roster = page.opponents_list;
    const headers = simulationHeaders(doc);
    if (!headers || !Array.isArray(roster) || roster.length !== rosterIds.size ||
        roster.some(opponent => !rosterIds.has(leagueId(opponent)))) return;

    const predictions = new Map<string, Element>();
    for (const row of doc.querySelectorAll(leagueRowsSelector)) {
        const id = leagueRowId(row);
        const prediction = row.querySelector(predictionSelector);
        if (!id || !prediction || !rosterIds.has(id)) return;
        // Import only the finished opponent cell. The player's booster button stays in its own document.
        predictions.set(id, document.importNode(prediction, true));
    }
    if (predictions.size !== rosterIds.size - 1) return;

    const opponents = new Map(roster.filter(opponent => hasLeagueTeam(opponent.player))
        .map(opponent => [leagueId(opponent), opponentSnapshot(opponent)]));
    if (Array.from(predictions.keys()).some(id => !opponents.has(id))) return;
    return { revision, headers, opponents, predictions };
}

export async function loadLeagueSimulation(signal: AbortSignal) {
    const url = new URL(leaguePageUrl(), location.href);
    if (url.origin !== location.origin || url.pathname !== leaguePage) throw new Error('League frame URL is unavailable');
    const rosterIds = new Set((window.opponents_list ?? []).map(leagueId).filter(Boolean));
    if (rosterIds.size < 2) throw new Error('League roster is unavailable');
    const revision = String(Date.now());
    url.searchParams.set(frameParam, revision);

    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'League simulation';
    frame.dataset.jarvisLeagueSimulationFrame = '';
    frame.src = url.href;

    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
    try {
        return await new Promise<LeagueSimulationSnapshot>((resolve, reject) => {
            deadline.throwIfAborted();
            const finish = (result?: LeagueSimulationSnapshot, error?: unknown) => {
                window.clearInterval(timer);
                deadline.removeEventListener('abort', abort);
                if (result) resolve(result);
                else reject(error);
            };
            const abort = () => finish(undefined, deadline.reason);
            const timer = window.setInterval(() => {
                try {
                    const result = readSimulationFrame(frame, url, rosterIds, revision);
                    if (result) finish(result);
                } catch (error) {
                    finish(undefined, error);
                }
            }, 100);
            deadline.addEventListener('abort', abort, { once: true });
            document.body.append(frame);
        });
    } finally {
        frame.remove();
    }
}

export function showLeagueSimulation(league: HTMLElement, snapshot: LeagueSimulationSnapshot) {
    for (const opponent of window.opponents_list ?? []) {
        const id = leagueId(opponent);
        const power = snapshot.opponents.get(id)?.power;
        if (snapshot.predictions.has(id) && typeof power === 'number' && Number.isFinite(power) && opponent.power !== power) {
            // Some add-ons make power read-only. Their rows can still show the imported prediction.
            Reflect.set(opponent, 'power', power);
        }
    }
    for (const row of league.querySelectorAll(leagueRowsSelector)) {
        const prediction = snapshot.predictions.get(leagueRowId(row));
        const column = row.querySelector('[column="power"]');
        const current = column?.querySelector('.sim-column');
        if (!prediction || !column || current?.getAttribute('data-jarvis-league-sim') === snapshot.revision) continue;
        const replacement = prediction.cloneNode(true) as Element;
        replacement.setAttribute('data-jarvis-league-sim', snapshot.revision);
        if (current) current.replaceWith(replacement);
        else column.replaceChildren(replacement);
    }
    league.querySelector(simHeaderSelector)?.setAttribute('tooltip', snapshot.headers.average);
    league.querySelector(challengeHeaderSelector)?.setAttribute('tooltip', snapshot.headers.expected);
}

export function leagueSimulationWasRedrawn(record: MutationRecord) {
    return record.target instanceof Element && (
        record.target.matches('.league_table .data-list, .head-column[column="power"] > span') ||
        Array.from(record.addedNodes).some(node => node instanceof Element && node.matches('.league_table')) ||
        (record.target.matches('.body-row:not(.player-row) [column="power"]') &&
            Array.from(record.addedNodes).some(node =>
                node instanceof Element && node.matches('.sim-column:not([data-jarvis-league-sim])')))
    );
}
