import type { LeagueFighter, LeagueOpponent, LeagueSimResult, LeagueTeam } from '../../game-types';
import { hasLeagueTeam, leagueId, loadLeaguePlayer } from './leagueRefreshData';

type SimulationPlayer = { player: LeagueFighter & { team: LeagueTeam }; multiplier: number };

export function hasLeagueSimulator() {
    return !!window.HHBattleSimulator?.simulateFromTeams || (!!window.HHPlusPlus?.Simulator &&
        !!window.opponents_list?.some(opponent => opponent.sim));
}

export async function getLeagueSimulationPlayer(
    snapshots: ReadonlyMap<string, LeagueOpponent>, selectedId: string, signal: AbortSignal
): Promise<SimulationPlayer | undefined> {
    if (!hasLeagueSimulator()) return;
    const { HHPlusPlus } = window;

    const candidates = [snapshots.get(selectedId), ...snapshots.values()];
    const available = candidates.find(opponent => {
        const id = leagueId(opponent);
        const history = opponent?.match_history?.[id];
        return /^\d+$/.test(id) && Array.isArray(history) && history.includes(null);
    });
    if (available) {
        const fresh = await loadLeaguePlayer(leagueId(available), signal).catch(() => undefined);
        if (hasLeagueTeam(fresh?.player)) return { player: fresh.player, multiplier: fresh.multiplier };
    }

    const playerId = String((window.Hero ?? window.shared?.Hero)?.infos?.id ?? '');
    const rosterPlayer = snapshots.get(playerId)?.player;
    const savedPlayer = HHPlusPlus?.Helpers?.lsGet?.('HHPlusPlusPlayerData') as LeagueFighter | undefined;
    const previous = window.opponents_list?.find(opponent => opponent.sim?.forSim?.playerTeam)?.sim?.forSim;
    const team = hasLeagueTeam(rosterPlayer) ? rosterPlayer.team : previous?.playerTeam ?? savedPlayer?.team;
    const player = { ...savedPlayer, ...rosterPlayer, team };
    if (hasLeagueTeam(player)) return { player, multiplier: previous?.mythicBoosterMultiplier ??
        (savedPlayer?.hasAME ? 1.15 : 1) };
}

export async function recalculateLeagueOpponent(opponent: LeagueOpponent, { player, multiplier }: SimulationPlayer) {
    const rival = opponent.player;
    if (!hasLeagueTeam(rival)) throw new Error('League team is unavailable');
    const { HHBattleSimulator, HHPlusPlus } = window;
    if (HHBattleSimulator?.simulateFromTeams) {
        // The league team stats already include equipped regular boosters.
        const result = await HHBattleSimulator.simulateFromTeams(player.team, rival.team, multiplier);
        if (!Number.isFinite(result.avgPoints) || !Number.isFinite(result.chance)) throw new Error('Invalid simulation');
        return {
            result,
            data: {
                ...opponent.sim,
                // Let the card simulator rebuild its own matchup and tooltip from the refreshed teams.
                forSim: { playerTeam: player.team, opponentTeam: rival.team, mythicBoosterMultiplier: multiplier }
            }
        };
    }

    const { League, Simulator } = HHPlusPlus;
    if (!League || !Simulator) throw new Error('League simulator is unavailable');
    const league = new League(true, { ...player, hasAME: multiplier === 1.15 }, opponent);
    const data = new Simulator(league.extract()).run();
    const chance = data.win;
    if (!data.points || chance == null || !Number.isFinite(chance)) throw new Error('Invalid simulation');
    const scores = Object.entries(data.points).filter(([, probability]) => probability > 0);
    if (!scores.length) throw new Error('Empty simulation');
    const result: LeagueSimResult = {
        avgPoints: scores.reduce((sum, [score, probability]) => sum + Number(score) * probability, 0),
        chance,
        minPoints: Math.min(...scores.map(([score]) => Number(score))),
        alwaysWin: chance === 1,
        neverWin: chance === 0
    };
    return { result, data };
}
