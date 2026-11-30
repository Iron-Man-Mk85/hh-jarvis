import type { LeagueBattleFighter, LeagueFighter, LeagueMatch, LeagueOpponent, LeagueTeam } from '../../game-types';

const combatStats = ['damage', 'defense', 'remaining_ego', 'chance'] as const;

export interface LeagueMatchup {
    hero: LeagueBattleFighter;
    opponent: LeagueBattleFighter;
}

export function leagueId(opponent?: LeagueOpponent) {
    return String(opponent?.player?.id_fighter ?? '');
}

export function hasLeagueTeam(player?: LeagueFighter): player is LeagueFighter & { team: LeagueTeam } {
    return !!player?.team?.caracs && Array.isArray(player.team.girls) &&
        Array.isArray(player.team.theme_elements) && Number.isFinite(Number(player.team.total_power));
}

function hasBattleStats(player?: LeagueFighter): player is LeagueBattleFighter {
    return hasLeagueTeam(player) && combatStats.every(stat => Number.isFinite(player[stat]));
}

export function leagueCombatChanged(before?: LeagueFighter, after?: LeagueFighter) {
    if (!hasLeagueTeam(after)) return false;
    const team = after.team;
    const previous = before?.team;
    return !previous || Object.keys(team).some(key =>
        JSON.stringify(team[key as keyof LeagueTeam]) !== JSON.stringify(previous[key as keyof LeagueTeam])) ||
        combatStats.some(stat => before?.[stat] !== after[stat]);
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
    // The game emits the roster as one JSON assignment, with an optional semicolon.
    const payload = html.match(/^[\t ]*var opponents_list\s*=\s*(\[[^\r\n]*\])[\t ;]*\r?$/m)?.[1];
    const roster = payload && JSON.parse(payload) as LeagueOpponent[];
    if (!Array.isArray(roster) || !roster.length) throw new Error('League standings are unavailable');
    return new Map(roster.filter(opponent => /^\d+$/.test(leagueId(opponent)) && hasLeagueTeam(opponent.player))
        .map(opponent => [leagueId(opponent), opponent]));
}

export async function loadLeagueOpponent(id: string, signal: AbortSignal) {
    const html = await fetchLeaguePage(`/leagues-pre-battle.html?id_opponent=${id}`, signal);
    // Only the player and match history values are JSON. The surrounding object uses JS property names.
    const fighter = html.match(/\bvar opponent_fighter\s*=\s*\{\s*player\s*:\s*(\{[^\r\n]*\}),\s*match_history\s*:\s*(\[[^\r\n]*\])/);
    const heroData = html.match(/^[\t ]*var hero_data\s*=\s*(\{[^\r\n]*\})[\t ;]*\r?$/m)?.[1];
    const snapshot: LeagueOpponent = {
        player: fighter ? JSON.parse(fighter[1]) as LeagueFighter : undefined,
        match_history: fighter ? { [id]: JSON.parse(fighter[2]) as LeagueMatch[] } : undefined
    };
    if (leagueId(snapshot) !== id || !hasLeagueTeam(snapshot.player)) throw new Error('Opponent details are unavailable');
    const hero = heroData ? JSON.parse(heroData) as LeagueFighter : undefined;
    const matchup: LeagueMatchup | undefined = hasBattleStats(hero) && hasBattleStats(snapshot.player)
        ? { hero, opponent: snapshot.player } : undefined;
    return { snapshot, matchup };
}

export function mergeLeagueOpponent(opponent: LeagueOpponent, snapshot: LeagueOpponent) {
    const player = opponent.player;
    if (!player || !hasLeagueTeam(snapshot.player)) return false;
    const combatChanged = leagueCombatChanged(player, snapshot.player);
    Object.assign(player, snapshot.player);
    if (snapshot.player.nickname != null) opponent.nickname = snapshot.player.nickname;
    if (snapshot.player.level != null) opponent.level = Number(snapshot.player.level);
    if (snapshot.place != null) opponent.place = snapshot.place;
    if (snapshot.change != null) opponent.change = snapshot.change;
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
    return combatChanged;
}
