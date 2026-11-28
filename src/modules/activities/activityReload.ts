export async function fetchActivities(tab: 'contests' | 'missions', signal: AbortSignal) {
    const response = await fetch(`/activities.html?tab=${tab}`, {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
    });
    if (!response.ok) throw new Error('Activities request failed');
    return response.text();
}

export function makeActivityReloadControl(title: string, reload: () => Promise<string | undefined>) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jarvis-activity-reload';
    button.title = title;
    button.setAttribute('aria-label', title);
    const icon = document.createElement('strong');
    icon.textContent = '↻';
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = 'Reload';
    button.append(icon, label);
    const status = document.createElement('div');
    status.className = 'jarvis-activity-reload-status';
    status.setAttribute('role', 'status');
    button.addEventListener('click', async event => {
        event.stopPropagation();
        if (button.getAttribute('aria-busy') === 'true') return;
        status.textContent = '';
        button.setAttribute('aria-busy', 'true');
        try {
            status.textContent = await reload() ?? '';
        } finally {
            button.removeAttribute('aria-busy');
        }
    });
    return { button, status };
}

export function positionActivityShortcuts(canvas: HTMLElement, bar: HTMLElement) {
    const close = canvas.parentElement?.querySelector(':scope > .close_cross');
    if (!close) return;

    const frame = canvas.getBoundingClientRect();
    const cross = close.getBoundingClientRect();
    const scaleX = frame.width / canvas.offsetWidth;
    const scaleY = frame.height / canvas.offsetHeight;
    if (!scaleX || !scaleY || !cross.width) return;

    bar.style.insetInlineEnd = `${Math.ceil((frame.right - cross.left) / scaleX + 8)}px`;
    bar.style.insetBlockStart = `${Math.round((cross.top + cross.height / 2 - frame.top) / scaleY)}px`;
}
