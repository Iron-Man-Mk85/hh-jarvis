import type { LeagueFighter, LeagueOpponent, LeagueTeam } from '../../game-types';

export const leaguePage = '/leagues.html';
export const leagueRowsSelector = '.league_table .body-row:not(.player-row)';

export function leagueRowId(row: Element) {
    return row.querySelector('.nickname[id-member]')?.getAttribute('id-member') ?? '';
}

export function leaguePageUrl() {
    return window.shared?.general?.getDocumentHref?.(leaguePage) ?? leaguePage;
}

export function leagueId(opponent?: LeagueOpponent) {
    return String(opponent?.player?.id_fighter ?? '');
}

export function hasLeagueTeam(player?: LeagueFighter): player is LeagueFighter & { team: LeagueTeam } {
    return !!player?.team?.caracs && Array.isArray(player.team.girls) &&
        Array.isArray(player.team.theme_elements) && Number.isFinite(Number(player.team.total_power));
}

export async function loadLeague(targets: ReadonlySet<string>, signal: AbortSignal) {
    const response = await fetch(leaguePageUrl(), {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
    });
    if (!response.ok) throw new Error('League request failed');
    const html = await response.text();
    // The roster supplies standings and booster times along with the fighter data for the card.
    const payload = html.match(/^[\t ]*var opponents_list\s*=\s*(\[[^\r\n]*\])[\t ;]*\r?$/m)?.[1];
    const roster = payload && JSON.parse(payload) as LeagueOpponent[];
    if (!Array.isArray(roster) || !roster.length) throw new Error('League standings are unavailable');
    return new Map(roster.filter(opponent => targets.has(leagueId(opponent)) && hasLeagueTeam(opponent.player))
        .map(opponent => [leagueId(opponent), opponent]));
}

export function mergeLeagueOpponent(opponent: LeagueOpponent, snapshot: LeagueOpponent) {
    const player = opponent.player;
    if (!player || !hasLeagueTeam(snapshot.player)) return;
    Object.assign(player, snapshot.player);
    if (snapshot.player.nickname != null) opponent.nickname = snapshot.player.nickname;
    if (snapshot.player.level != null) opponent.level = Number(snapshot.player.level);
    if (snapshot.place != null) opponent.place = snapshot.place;
    if (snapshot.change != null) opponent.change = snapshot.change;
    if (snapshot.country != null) opponent.country = snapshot.country;
    if (snapshot.country_text != null) opponent.country_text = snapshot.country_text;
    if (snapshot.player_league_points != null) opponent.player_league_points = snapshot.player_league_points;
    if (Array.isArray(snapshot.boosters)) opponent.boosters = snapshot.boosters;

    const id = leagueId(opponent);
    const history = snapshot.match_history?.[id];
    if (Array.isArray(history)) {
        const previous = opponent.match_history?.[id];
        // A pending or just-finished challenge can be ahead of the server snapshot.
        const results = history.map((match, index) => match ?? (Array.isArray(previous) ? previous[index] : null) ?? null);
        (opponent.match_history ??= {})[id] = results;
        opponent.match_history_sorting = results.filter(Boolean).length;
        opponent.can_fight = Number(results.some(match => match === null));
    }
}
