import type { LeagueFighter, LeagueOpponent, LeagueTeam } from '../../game-types';
import { hasLeagueTeam, leagueId } from './leagueRefreshData';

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
    const images = Array.from(icons?.querySelectorAll<HTMLImageElement>('img.team-theme') ?? []);
    if (!icons || !images.length) return;

    const src = themes.length ? themes.map(theme => theme.ico_url) : [images[0].src.split('/pictures/')[0] + teamThemeFallback];
    if (images.length === src.length && images.every((image, index) => image.getAttribute('src') === src[index])) return;
    images.forEach(image => image.remove());
    src.forEach((url, index) => {
        const image = document.createElement('img');
        image.className = 'team-theme icon';
        image.src = url;
        image.setAttribute('tooltip', window.GT?.design?.[themes[index]?.flavor ?? 'balanced_theme_flavor'] ?? '');
        icons.append(image);
    });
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

export async function refreshLeagueSimulation(opponent: LeagueOpponent, hero?: LeagueFighter): Promise<LeagueSimulationView | undefined> {
    const team = opponent.player?.team;
    if (!team || !opponent.sim) return;

    const { HHBattleSimulator, HHPlusPlus } = window;
    const previous = opponent.sim.forSim;
    const playerTeam = previous?.playerTeam ?? hero?.team;
    if (HHBattleSimulator && playerTeam) {
        const multiplier = previous?.mythicBoosterMultiplier;
        // sim v4 recomputes its card and popup data when the old result is absent.
        opponent.sim = { ...opponent.sim, forSim: { playerTeam, opponentTeam: team, mythicBoosterMultiplier: multiplier } };
        const result = await HHBattleSimulator.simulateFromTeams(playerTeam, team, multiplier);
        return { points: result.avgPoints, chance: result.chance, guaranteed: result.minPoints >= 25,
            alwaysWin: result.alwaysWin, neverWin: result.neverWin };
    }

    const { League, Simulator, Helpers } = HHPlusPlus;
    const player = Helpers.lsGet?.('HHPlusPlusPlayerData') as LeagueFighter | undefined;
    if (!League || !Simulator || !player) return;
    const result = new Simulator(new League(true, player, opponent).extract()).run();
    if (!result.points || !Number.isFinite(result.win)) return;
    const points = Object.entries(result.points).reduce((sum, [score, chance]) => sum + Number(score) * chance, 0);
    opponent.sim = result;
    return { points, chance: result.win!, guaranteed: result.points[25] === 1, alwaysWin: result.win === 1, neverWin: result.win === 0 };
}

export function updateLeagueSimulationCell(row: HTMLElement, opponent: LeagueOpponent, result: LeagueSimulationView) {
    const column = row.querySelector('[column="power"]');
    const sim = column?.querySelector('.sim-column');
    const points = result.points.toLocaleString(undefined, { maximumFractionDigits: 2 });
    const chance = result.chance.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 2 });
    if (sim) {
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
        updateText(column?.querySelector('.matchRating-expected .matchRating-value') ?? null, points);
        updateText(column?.querySelector('.matchRating-win-chance .matchRating-value') ?? null, chance);
    }
    opponent.power = result.points;
}
