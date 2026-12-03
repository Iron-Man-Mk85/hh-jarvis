import type { LeagueFighter, LeagueOpponent, LeagueTeam } from '../../game-types';

export function leagueId(opponent?: LeagueOpponent) {
    return String(opponent?.player?.id_fighter ?? '');
}

export function hasLeagueTeam(player?: LeagueFighter): player is LeagueFighter & { team: LeagueTeam } {
    return !!player?.team?.caracs && Array.isArray(player.team.girls) &&
        Array.isArray(player.team.theme_elements) && Number.isFinite(Number(player.team.total_power));
}

async function fetchLeaguePage(path: string, signal: AbortSignal) {
    const url = window.shared?.general?.getDocumentHref?.(path) ?? path;
    const response = await fetch(url, {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
    });
    if (!response.ok) throw new Error('League request failed');
    return response.text();
}

export async function loadLeague(signal: AbortSignal) {
    const html = await fetchLeaguePage('/leagues.html', signal);
    // The roster supplies standings and booster times along with the fighter data for the card.
    const payload = html.match(/^[\t ]*var opponents_list\s*=\s*(\[[^\r\n]*\])[\t ;]*\r?$/m)?.[1];
    const roster = payload && JSON.parse(payload) as LeagueOpponent[];
    if (!Array.isArray(roster) || !roster.length) throw new Error('League standings are unavailable');
    return new Map(roster.filter(opponent => leagueId(opponent) && hasLeagueTeam(opponent.player))
        .map(opponent => [leagueId(opponent), opponent]));
}

export async function loadLeaguePlayer(id: string, signal: AbortSignal) {
    const html = await fetchLeaguePage(`/leagues-pre-battle.html?id_opponent=${id}`, signal);
    const hero = html.match(/\bvar hero_data\s*=\s*(\{[^\r\n]*\})[\t ;]*\r?$/m)?.[1];
    const opponent = html.match(/\bvar opponent_fighter\s*=\s*\{\s*player\s*:\s*(\{[^\r\n]*\}),/)?.[1];
    const player: LeagueFighter | undefined = hero ? JSON.parse(hero) : undefined;
    const rival: LeagueFighter | undefined = opponent ? JSON.parse(opponent) : undefined;
    if (!hasLeagueTeam(player) || !hasLeagueTeam(rival) || String(rival.id_fighter) !== id) return;

    // The pre-battle attack includes both elemental dominance and the player's league booster.
    const dominated = new Set((rival.team.theme ?? '').split(','));
    const elements = ['fire', 'nature', 'stone', 'sun', 'water'];
    const advantages = player.team.theme_elements.filter(({ domination }) =>
        domination && elements.includes(domination) && dominated.has(domination)).length;
    const multiplier = Math.round(100 * Number(player.damage) / (player.team.caracs.damage * (1 + advantages / 10))) / 100;
    if (Number.isFinite(multiplier) && multiplier > 0) return { player, multiplier };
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
