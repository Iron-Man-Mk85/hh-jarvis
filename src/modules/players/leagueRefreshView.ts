import type { LeagueFighter, LeagueOpponent, LeagueSimulation, LeagueSimulationResult, LeagueTeam } from '../../game-types';
import { hasLeagueTeam, leagueId, type LeagueMatchup } from './leagueRefreshData';

export type LeagueSimulationView = {
    points: number;
    chance: number;
    guaranteed: boolean;
    alwaysWin: boolean;
    neverWin: boolean;
};

const teamThemeFallback = '/pictures/girls_elements/Multicolored.png';
const statIds = ['player_attack_stat', 'player_defence_stat', 'player_ego_stat', 'player_harmony_stat'];

function formatNumber(value: number) {
    return window.number_reduce?.(value) ?? new Intl.NumberFormat().format(value);
}

function updateText(element: Element | null, value: string) {
    if (!element) return;
    // League Tracker can append a score delta as a second line in the same cell.
    const text = Array.from(element.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (text) text.textContent = value;
    else element.prepend(value);
}

export function boosterSignature(boosters: LeagueOpponent['boosters']) {
    return JSON.stringify(boosters?.map(({ expiration, ...booster }) => booster.lifetime == null ? { expiration, ...booster } : booster));
}

function updateTeam(row: HTMLElement, team: LeagueTeam) {
    const column = row.querySelector('[column="team"]');
    const icons = column?.querySelector('.button_team_synergy');
    const power = column?.querySelector('.team-power');
    if (power) power.textContent = new Intl.NumberFormat().format(Math.ceil(Number(team.total_power)));
    const themes = team.theme_elements;
    // League Tracker's skill badges use the same classes as its element icons.
    const images = Array.from(icons?.querySelectorAll<HTMLImageElement>('img.team-theme[src*="pictures/girls_elements/"]') ?? []);
    if (!icons || !images.length) return;

    const src = themes.length ? themes.map(theme => theme.ico_url) : [images[0].src.split('/pictures/')[0] + teamThemeFallback];
    const afterElements = images.at(-1)?.nextSibling ?? null;
    src.forEach((url, index) => {
        const image = images[index] ?? document.createElement('img');
        if (image.getAttribute('src') === url) return;
        image.src = url;
        image.setAttribute('tooltip', window.GT?.design?.[themes[index]?.flavor ?? 'balanced_theme_flavor'] ?? '');
        if (!images[index]) {
            image.className = 'team-theme icon';
            icons.insertBefore(image, afterElements);
        }
    });
    images.slice(src.length).forEach(image => image.remove());
}

export function updateLeagueRow(row: HTMLElement, opponent: LeagueOpponent, boostersChanged: boolean) {
    const player = opponent.player;
    if (!hasLeagueTeam(player)) return;
    const score = Number(opponent.player_league_points);
    if (opponent.place != null) updateText(row.querySelector('[column="place"]'), String(opponent.place));
    if (Number.isFinite(score)) updateText(row.querySelector('[column="player_league_points"]'), formatNumber(score));
    if (player.level != null) updateText(row.querySelector('[column="level"]'), String(player.level));
    if (player.nickname != null) updateText(row.querySelector('.nickname[id-member]'), player.nickname);

    const change = row.querySelector('[column="change"]');
    const direction = opponent.change;
    if (change && direction != null) {
        let icon = change.querySelector('.change_icn');
        if (direction === 'up' || direction === 'down') {
            if (!icon) {
                icon = document.createElement('span');
                change.prepend(icon);
            }
            icon.className = direction === 'up' ? 'change_icn promote_icn' : 'change_icn demote_icn';
        } else icon?.remove();
    }

    updateTeam(row, player.team);
    const { damage, defense, ego, chance } = player.team.caracs;
    [damage, defense, ego, chance].forEach((value, index) => {
        const cell = row.querySelector(`[column="boosters"] [id="${statIds[index]}"] .carac_value`);
        if (Number.isFinite(Number(value))) updateText(cell, formatNumber(Number(value)));
    });
    const history = opponent.match_history?.[leagueId(opponent)];
    if (Array.isArray(history)) {
        row.querySelectorAll('[column="match_history_sorting"] .result').forEach((cell, index) => {
            const match = history[index];
            cell.classList.toggle('won', match?.attacker_won === 'won');
            cell.classList.toggle('lost', match?.attacker_won === 'lost');
            if (match) updateText(cell, String(match.match_points));
        });
        if (!opponent.can_fight) row.querySelector('[column="can_fight"] a')?.remove();
    }

    const slots = row.querySelector('[column="boosters"] .boosters');
    const rewards = window.shared?.reward?.newReward;
    if (boostersChanged && slots && rewards?.slot && opponent.boosters) {
        slots.innerHTML = opponent.boosters.map(booster => rewards.slot?.(booster, 'xs')).join('');
    }
    const power = row.querySelector('[column="power"]');
    if (power && !opponent.sim && !power.children.length && Number.isFinite(Number(player.team.power_display))) {
        opponent.power = Number(player.team.power_display);
        updateText(power, formatNumber(opponent.power));
    }
}

function simulationView(result: LeagueSimulationResult): LeagueSimulationView {
    return { points: result.avgPoints, chance: result.chance, guaranteed: result.minPoints >= 25,
        alwaysWin: result.alwaysWin, neverWin: result.neverWin };
}

export async function calculateLeagueSimulation(opponent: LeagueOpponent, matchup?: LeagueMatchup):
    Promise<{ data: LeagueSimulation; view: LeagueSimulationView } | undefined> {
    const team = opponent.player?.team;
    if (!team || !opponent.sim) return;

    const { HHBattleSimulator, HHPlusPlus } = window;
    const previous = opponent.sim.forSim;
    if (matchup && HHBattleSimulator?.simulateFromFightersEx) {
        // The simulator uses the same fighter input on the game's pre-battle page.
        const result = await HHBattleSimulator.simulateFromFightersEx('Full', matchup.hero, matchup.opponent);
        if (!Number.isFinite(result.avgPoints) || !Number.isFinite(result.chance)) throw new Error('League simulation failed');
        return {
            data: {
                ...opponent.sim,
                points: result.pointsTable,
                win: result.chance,
                scoreClass: result.chance > 0.9 ? 'plus' : result.chance < 0.5 ? 'minus' : 'close',
                forSim: {
                    playerTeam: matchup.hero.team,
                    opponentTeam: matchup.opponent.team,
                    mythicBoosterMultiplier: previous?.mythicBoosterMultiplier,
                    hasAssumptions: false,
                    result: Promise.resolve(result),
                    battleTable: 'Calculated from this matchup’s pre-battle stats and skills.'
                }
            },
            view: simulationView(result)
        };
    }

    const playerTeam = previous?.playerTeam;
    if (HHBattleSimulator && playerTeam) {
        const multiplier = previous.mythicBoosterMultiplier;
        const result = await HHBattleSimulator.simulateFromTeams(playerTeam, team, multiplier);
        return {
            data: { ...opponent.sim, forSim: { playerTeam, opponentTeam: team, mythicBoosterMultiplier: multiplier } },
            view: simulationView(result)
        };
    }

    const { League, Simulator, Helpers } = HHPlusPlus;
    const player = Helpers.lsGet?.('HHPlusPlusPlayerData') as LeagueFighter | undefined;
    if (!League || !Simulator || !player) return;
    const result = new Simulator(new League(true, player, opponent).extract()).run();
    if (!result.points || !Number.isFinite(result.win)) return;
    const points = Object.entries(result.points).reduce((sum, [score, chance]) => sum + Number(score) * chance, 0);
    return { data: result, view: { points, chance: result.win!, guaranteed: result.points[25] === 1,
        alwaysWin: result.win === 1, neverWin: result.win === 0 } };
}

function formatSimValue(value: number, digits: number) {
    const scale = 10 ** digits;
    // Round one extra digit before truncating so floating point noise does not change the displayed result.
    return (Math.trunc(Math.round(value * scale * 10) / 10) / scale).toLocaleString();
}

export function updateLeagueSimulationCell(row: HTMLElement, opponent: LeagueOpponent, result: LeagueSimulationView) {
    const column = row.querySelector('[column="power"]');
    const sim = column?.querySelector('.sim-column');
    if (sim) {
        const percentage = result.chance * 100;
        const points = formatSimValue(result.points, result.points > 24.9 ? 3 : 2);
        const chance = `${formatSimValue(percentage, percentage >= 10 ? 1 : percentage >= 0.01 ? 2 : 3)}%`;
        const values = sim.classList.contains('sim-column-small') ? Array.from(sim.children) : [sim];
        [points, chance].forEach((value, index) => {
            const cell = values[index];
            if (!cell) return;
            const mark = cell.querySelector('.sim-mark');
            if (mark) {
                mark.toggleAttribute('hidden', index === 0 ? !result.guaranteed : !result.alwaysWin && !result.neverWin);
                mark.classList.toggle('xUncheck_mix_icn', index === 1 && result.neverWin);
                mark.classList.toggle('vCheck_mix_icn', index === 0 || result.alwaysWin);
            }
            updateText(cell, value);
        });
    } else {
        const points = result.points.toLocaleString(undefined, { maximumFractionDigits: 2 });
        const chance = result.chance.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 2 });
        updateText(column?.querySelector('.matchRating-expected .matchRating-value') ?? null, points);
        updateText(column?.querySelector('.matchRating-win-chance .matchRating-value') ?? null, chance);
    }
    opponent.power = result.points;
}
