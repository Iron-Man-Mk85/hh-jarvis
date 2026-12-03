import type { LeagueBooster, LeagueOpponent, LeagueSimResult, LeagueTeam } from '../../game-types';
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

function withBoosterProgress(slot: HTMLElement, booster: LeagueBooster) {
    const charges = booster.item?.rarity === 'mythic';
    const remaining = Number(charges ? booster.usages_remaining : booster.expiration);
    const duration = Number(booster.item?.duration);
    const maximum = charges ? Number(booster.item?.default_usages) : duration === 1440 ? 86400 : duration;
    if (!Number.isFinite(remaining) || !Number.isFinite(maximum) || maximum <= 0) return slot;

    const fraction = Math.max(0, Math.min(1, remaining / maximum));
    const ring = document.createElement('div');
    ring.className = 'circular-progress';
    const circle = document.createElement('div');
    circle.className = 'circle';
    const color = fraction > 0.5 ? 'green' : fraction > 0.2 ? 'yellow' : 'red';
    for (const [side, degrees] of [['left', Math.max(0, fraction * 360 - 180)],
        ['right', Math.min(180, fraction * 360)]] as const) {
        const bar = document.createElement('div');
        bar.className = `circle-bar ${side}`;
        bar.classList.toggle('flashing', fraction === 0);
        const fill = document.createElement('div');
        fill.className = fraction ? `progress ${color}` : 'progress';
        fill.style.transform = `rotate(${degrees}deg)`;
        bar.append(fill);
        circle.append(bar);
    }
    slot.classList.toggle('expired', fraction === 0);
    ring.append(circle, slot);
    return ring;
}

function updateBoosters(row: HTMLElement, boosters: LeagueBooster[]) {
    const slots = row.querySelector('[column="boosters"] .boosters');
    const rewards = window.shared?.reward?.newReward;
    if (!slots || !rewards?.slot) return;
    // HH++ adds the meters on table creation. Reapply its presentation for the new slots in this row.
    const league = row.closest('#leagues');
    const showProgress = !!league?.querySelector('#league_filter, .league_table .boosters .circular-progress');
    const template = document.createElement('template');
    const fragment = document.createDocumentFragment();
    for (const booster of boosters) {
        template.innerHTML = rewards.slot(booster, 'xs');
        const slot = template.content.querySelector<HTMLElement>('.slot');
        if (!slot) return;
        const expiry = new Date(Number(booster.lifetime) * 1000);
        if (expiry.getTime() > 0) {
            const time = expiry.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
            slot.setAttribute('additional-tooltip-info', JSON.stringify({
                additionalText: `<span class="booster-expire">Ends at <span class="orange">${time}</span></span>`
            }));
        }
        fragment.append(showProgress ? withBoosterProgress(slot, booster) : slot);
    }
    slots.replaceChildren(fragment);
}

function formatPrediction(value: number, precision: number) {
    const scale = 10 ** precision;
    return (Math.floor(Math.round(value * scale * 10) / 10) / scale).toLocaleString();
}

export function updateLeaguePrediction(row: HTMLElement, result: LeagueSimResult | null, showMarks: boolean) {
    const column = row.querySelector('[column="power"]');
    const sim = column?.querySelector<HTMLElement>('.sim-column');
    if (!result) {
        if (sim && sim.textContent !== '-') {
            sim.classList.remove('sim-column-small');
            sim.style.removeProperty('color');
            sim.textContent = '-';
        }
        return;
    }
    const points = formatPrediction(result.avgPoints, 2);
    const percent = result.chance * 100;
    const chance = `${formatPrediction(percent, percent >= 10 ? 1 : percent >= 0.01 ? 2 : 3)}%`;
    if (!sim) {
        updateText(column?.querySelector('.matchRating-expected .matchRating-value') ?? null, points);
        updateText(column?.querySelector('.matchRating-win-chance .matchRating-value') ?? null, chance);
        return;
    }

    const cells = sim.classList.contains('sim-column-small') ? Array.from(sim.children) as HTMLElement[] : [sim];
    [
        { value: points, mark: result.minPoints >= 25 ? 'vCheck_mix_icn' : '', rating: (result.avgPoints - 3) / 22 },
        { value: chance, mark: result.alwaysWin ? 'vCheck_mix_icn' : result.neverWin ? 'xUncheck_mix_icn' : '', rating: result.chance }
    ].forEach(({ value, mark, rating }, index) => {
        const cell = cells[index];
        if (!cell) return;
        const oldMark = cell.querySelector('.sim-mark');
        if (showMarks && mark) {
            const icon = oldMark ?? document.createElement('div');
            icon.className = `${mark} sim-mark`;
            if (!oldMark) cell.prepend(icon);
        } else oldMark?.remove();
        const hue = 120 * Math.min(1, Math.max(0, rating)) ** 3;
        cell.style.color = `hsl(${hue} 100% 50%)`;
        updateText(cell, value);
    });
}

export function updateLeaguePredictionSummary(league: HTMLElement, results: ReadonlyMap<string, LeagueSimResult | null>) {
    const simHeader = league.querySelector('.head-column[column="power"] > span');
    const challengeHeader = league.querySelector('.head-column[column="match_history_sorting"] > span');
    const tooltip = simHeader?.getAttribute('tooltip');
    if (!tooltip?.includes('Sum:') || !tooltip.includes('Average:')) return;

    let simulated = 0;
    let sum = 0;
    let expectedScore = 0;
    let totalChallenges = 0;
    for (const opponent of window.opponents_list ?? []) {
        const id = leagueId(opponent);
        const history = opponent.match_history?.[id];
        if (!Array.isArray(history)) continue;
        const prediction = results.get(id);
        const points = prediction === undefined ? Number(opponent.power) : prediction?.avgPoints ?? 0;
        const hasPrediction = points >= 3 && points <= 25.00001;
        if (hasPrediction) {
            simulated++;
            sum += points;
        }
        const completed = history.filter(match => match != null);
        totalChallenges += 3;
        expectedScore += completed.reduce((score, match) => score + Number(match.match_points), 0);
        if (hasPrediction) expectedScore += points * (3 - completed.length);
    }
    if (!simulated) return;
    const average = (points: number) => formatPrediction(points, points > 24.9 ? 3 : 2);
    simHeader?.setAttribute('tooltip', `Sum: <em>${formatPrediction(sum * 3, 1)}</em><br>Average: <em>${average(sum / simulated)}</em>`);
    if (totalChallenges && challengeHeader?.getAttribute('tooltip')?.includes('Score expected:')) {
        challengeHeader.setAttribute('tooltip', `Score expected: <em>${formatPrediction(expectedScore, 1)}</em><br>Average: <em>${average(expectedScore / totalChallenges)}</em>`);
    }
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
    const avatar = row.querySelector('[column="nickname"] .square-avatar-wrapper');
    if (player.level != null) {
        const level = String(player.level);
        updateText(row.querySelector('[column="level"]'), level);
        const overlay = avatar?.querySelector(':scope > div[style*="position: absolute"]');
        if (overlay && /^\d+$/.test(overlay.textContent?.trim() ?? '')) updateText(overlay, level);
    }
    const portrait = avatar?.querySelector('img');
    if (portrait && player.ico && portrait.getAttribute('src') !== player.ico) portrait.src = player.ico;
    if (player.nickname != null) updateText(row.querySelector('.nickname[id-member]'), player.nickname);
    const flag = row.querySelector('[column="nickname"] .country');
    if (flag && opponent.country && /^[a-z0-9_-]+$/i.test(opponent.country)) {
        const countryClass = 'country-' + opponent.country.toLowerCase();
        const currentClass = Array.from(flag.classList).find(name => name.startsWith('country-'));
        if (currentClass !== countryClass) {
            if (currentClass) flag.classList.remove(currentClass);
            flag.classList.add(countryClass);
        }
        if (opponent.country_text != null) flag.setAttribute('hh_title', opponent.country_text);
    }

    const change = row.querySelector('[column="change"]');
    const direction = opponent.change;
    if (change && direction != null) {
        let icon = row.querySelector('.change_icn');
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

    if (boostersChanged && opponent.boosters) updateBoosters(row, opponent.boosters);
    const power = row.querySelector('[column="power"]');
    if (power && !opponent.sim && !power.children.length && Number.isFinite(Number(player.team.power_display))) {
        opponent.power = Number(player.team.power_display);
        updateText(power, formatNumber(opponent.power));
    }
}
