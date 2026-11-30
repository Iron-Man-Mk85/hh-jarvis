import type { LeagueOpponent, LeagueTeam } from '../../game-types';
import { hasLeagueTeam, leagueId } from './leagueRefreshData';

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
