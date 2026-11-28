import { makeActivityReloadControl, positionActivityShortcuts } from '../activities/activityReload';

interface ContestShortcut {
    id: string;
    category: string;
    name: string;
    rank: string;
    skipped: boolean;
}

export function renderContestShortcuts(
    canvas: HTMLElement,
    contests: ContestShortcut[],
    selected: string | null,
    reloadAll: boolean,
    select: (id: string) => void,
    reload: () => Promise<string | undefined>
) {
    let bar = canvas.querySelector<HTMLElement>(':scope > .jarvis-contest-shortcuts');
    if (!contests.length) {
        bar?.remove();
        return;
    }
    if (!bar) {
        bar = document.createElement('div');
        bar.className = 'jarvis-activity-shortcuts jarvis-contest-shortcuts';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Contest shortcuts');
        const { button, status } = makeActivityReloadControl('Reload selected contest', reload);
        bar.addEventListener('click', event => {
            if (!(event.target instanceof Element)) return;
            const id = event.target.closest<HTMLButtonElement>('button[data-contest-id]')?.dataset.contestId;
            if (id) select(id);
        });
        bar.append(button, status);
        canvas.prepend(bar);
        positionActivityShortcuts(canvas, bar);
    }

    const reloadButton = bar.querySelector<HTMLButtonElement>('.jarvis-activity-reload');
    if (reloadButton) {
        const title = reloadAll ? (contests.length > 1 ? 'Reload all active contests' : 'Reload active contest') : 'Reload selected contest';
        reloadButton.disabled = !reloadAll && !contests.some(contest => contest.id === selected);
        if (reloadButton.title !== title) {
            reloadButton.title = title;
            reloadButton.setAttribute('aria-label', title);
        }
    }
    const reloadTarget = reloadAll ? 'all' : selected ?? '';
    if (bar.dataset.reloadTarget !== reloadTarget) {
        bar.dataset.reloadTarget = reloadTarget;
        bar.querySelector('.jarvis-activity-reload-status')?.replaceChildren();
    }
    const buttons = new Map(Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-contest-id]'),
        button => [button.dataset.contestId, button]));
    const categories = contests.map(contest => contest.category);
    for (const [index, { id, category, name, rank, skipped }] of contests.entries()) {
        let button = buttons.get(id);
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.dataset.contestId = id;
            button.append(document.createElement('span'), document.createElement('strong'));
        }
        const type = categories.indexOf(category) === categories.lastIndexOf(category) ?
            category : `${category} ${categories.slice(0, index + 1).filter(value => value === category).length}`;
        const [label, placement] = Array.from(button.children);
        if (label.textContent !== type) label.textContent = type;
        if (placement.textContent !== (rank || '–')) placement.textContent = rank || '–';
        button.classList.toggle('jarvis-contest-shortcut-skipped', skipped);
        const description = `${type} · ${name} · ${rank ? `Rank ${rank}` : 'Rank unavailable'}${skipped ? ' · Skipped for today' : ''}`;
        if (button.title !== description) {
            button.title = description;
            button.setAttribute('aria-label', description);
        }
        const pressed = String(id === selected);
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);

        if (button !== bar.children[index]) bar.insertBefore(button, bar.children[index] ?? null);
        buttons.delete(id);
    }
    for (const button of buttons.values()) button.remove();
}
