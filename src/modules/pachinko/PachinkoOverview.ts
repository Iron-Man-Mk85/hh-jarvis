import { $, currentPage } from '../../game';
import { HHModule, type ModuleSettings } from '../../HHModule';
import { settingHelp } from '../../settingsHelp';
import { PachinkoArtwork } from './PachinkoArtwork';
import { watchRewardTooltips } from './watchRewardTooltips';
import css from './pachinkoOverview.css';

interface GameOption {
    games_number: number;
    button_type: number;
    orbs: number;
    orbs_name: string;
}

interface GameMachine {
    type: string;
    banner?: { background?: string };
    content?: { background?: string; games?: GameOption[] };
}

declare global {
    const pachinkoDef: GameMachine[] | undefined;
    interface Window {
        pachinkoDef?: GameMachine[];
    }
}

interface Machine {
    index: string;
    type: string;
    title: string;
    choice: HTMLElement;
    games: GameOption[];
    images: string[];
}

type Payment = 'free' | 'orb';

interface Play {
    machine: Machine;
    slot: number;
    orb: string;
    payment: Payment;
}

interface ObservedPayment {
    modelStock: number;
    modelFree: boolean;
    stock: number;
    free: boolean;
}

const choiceSelector = '.choosing-pachinko-game [type-pachinko][index-game]';
const overviewClass = 'jarvis-pachinko-orb-list';
const busyAttribute = 'data-jarvis-pachinko-playing';
const cashBusyAttribute = 'data-ultron-pachinko-playing';

function imageUrl(source?: string) {
    if (!source) return null;
    try {
        const url = new URL(source, location.href);
        return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function listMachines(): Machine[] {
    const def = window.pachinkoDef ?? (typeof pachinkoDef === 'undefined' ? undefined : pachinkoDef);
    if (!Array.isArray(def)) return [];

    return Array.from(document.querySelectorAll<HTMLElement>(choiceSelector)).flatMap(choice => {
        const index = choice.getAttribute('index-game')!;
        const type = choice.getAttribute('type-pachinko')!;
        const machine = def[Number(index)];
        const games = machine?.content?.games;
        if (machine?.type !== type || !Array.isArray(games) || !games.length) return [];

        const title = choice.querySelector('.title-text')?.textContent?.replaceAll('★', '').trim() || type;
        const banner = imageUrl(machine.banner?.background);
        const cover = imageUrl(machine.content?.background);
        return [{ index, type, title, choice, games, images: [...new Set([banner, cover].filter(url => url !== null))] }];
    });
}

function nativeOrbInfo(button: HTMLButtonElement) {
    const amount = button.querySelector('.orbs-amount')?.textContent;
    const match = amount?.match(/^\s*(\d+)\s*\/\s*([\d\s,.\u00a0\u202f]+)$/);
    return match ? { cost: Number(match[1]), stock: Number(match[2].replace(/\D/g, '')) } : null;
}

function isFreeSpin(button: HTMLButtonElement) {
    return button.getAttribute('data-free') === 'true';
}

function isPachinkoPlay(data: unknown) {
    if (typeof data !== 'string') return false;
    const params = new URLSearchParams(data);
    return params.get('class') === 'Pachinko' && params.get('action') === 'play';
}

export class PachinkoOverview extends HHModule {
    private root: HTMLElement | null = null;
    private shell: HTMLElement | null = null;
    private panel: HTMLElement | null = null;
    private style: HTMLStyleElement | null = null;
    private list: HTMLTableSectionElement | null = null;
    private status: HTMLElement | null = null;
    private toggle: HTMLButtonElement | null = null;
    private artwork: PachinkoArtwork | null = null;
    private observer: MutationObserver | null = null;
    private stopWatchingRewardTooltips?: () => void;
    private frame = 0;
    private timeout = 0;
    private pending: Play | null = null;
    private signature = '';
    private open = true;
    private buttons: { machineIndex: string; slot: number; button: HTMLButtonElement; balance: HTMLElement }[] = [];
    private readonly nativeRequests = new Set<JQuery.jqXHR>();
    private readonly observedPayments = new Map<string, ObservedPayment>();

    constructor() {
        const baseKey = 'pachinkoOverview';
        super({ name: baseKey, configSchema: {
            baseKey,
            default: false,
            label: settingHelp('Pachinko quick view', 'See every available Pachinko machine, its play options, orb counts, and artwork in one view.'),
            subSettings: [{
                key: 'openQuickView',
                label: settingHelp('Open in Quick view', 'Start in Quick view when you open Pachinko. Turn this off to start in Original view.'),
                default: true
            }]
        } });
    }

    shouldRun() {
        return currentPage === '/pachinko.html';
    }

    run({ openQuickView = true }: ModuleSettings = {}) {
        if (this.hasRun || !this.shouldRun()) return;
        this.hasRun = true;
        this.open = openQuickView;
        this.stopWatchingRewardTooltips = watchRewardTooltips();
        this.observer = new MutationObserver(mutations => {
            if (!this.root?.isConnected || mutations.some(({ target }) => {
                const el = target instanceof Element ? target : target.parentElement;
                return el && !this.panel?.contains(el) && (
                    el === this.root || el.closest('#pachinko_whole, .choosing-pachinko-game, #content-unscaled')
                );
            })) this.queueSync();
        });
        this.observer.observe(document.body, {
            childList: true, subtree: true, characterData: true, attributes: true,
            attributeFilter: ['type-panel', 'selected', 'index-game', 'orb_name', 'data-free', 'disabled', cashBusyAttribute]
        });
        $(document).on('ajaxSend.jarvisPachinko', (_event, xhr, settings: JQuery.AjaxSettings) => {
            if (!isPachinkoPlay(settings.data)) return;
            this.nativeRequests.add(xhr);
            this.publishBusy();
            this.queueSync();
        }).on('ajaxComplete.jarvisPachinko', (_event, xhr) => {
            if (!this.nativeRequests.delete(xhr)) return;
            this.publishBusy();
            this.queueSync();
        });
        this.sync();
    }

    tearDown() {
        this.observer?.disconnect();
        this.observer = null;
        this.stopWatchingRewardTooltips?.();
        this.stopWatchingRewardTooltips = undefined;
        $(document).off('.jarvisPachinko');
        this.nativeRequests.clear();
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.clearPending();
        this.unmount();
        this.hasRun = false;
    }

    private queueSync() {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.sync();
        });
    }

    private unmount() {
        this.root?.removeAttribute(busyAttribute);
        document.body.classList.remove(overviewClass);
        this.artwork?.destroy();
        this.artwork = null;
        this.toggle?.remove();
        this.shell?.remove();
        this.style?.remove();
        this.root = this.shell = this.panel = this.style = this.list = this.status = this.toggle = null;
        this.signature = '';
        this.buttons = [];
        this.observedPayments.clear();
    }

    private mount(root: HTMLElement) {
        const shell = document.createElement('div');
        shell.id = 'jarvis-pachinko-shell';
        shell.className = 'general_tabs';
        const panel = document.createElement('div');
        panel.id = 'jarvis-pachinko-overview';
        panel.className = 'base_block lead_wrapper';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', 'Pachinko quick view');
        panel.innerHTML = `
            <div class="jarvis-pachinko-header"><h2>Pachinko</h2></div>
            <div class="jarvis-pachinko-content">
                <table><thead><tr><th scope="col">Machine</th><th scope="col">Play</th></tr></thead><tbody></tbody></table>
            </div>
            <p class="jarvis-pachinko-status" role="status"></p>`;
        shell.append(panel);
        this.root = root;
        this.shell = shell;
        this.panel = panel;
        this.list = panel.querySelector('tbody')!;
        this.status = panel.querySelector('.jarvis-pachinko-status')!;
        this.artwork = new PachinkoArtwork(message => { if (this.status) this.status.textContent = message; });
        this.toggle = document.createElement('button');
        this.toggle.id = 'jarvis-pachinko-toggle';
        this.toggle.className = 'blue_button_L';
        this.toggle.type = 'button';
        this.toggle.setAttribute('aria-controls', panel.id);
        this.toggle.addEventListener('click', () => this.setOpen(panel.hidden));
        this.style = document.createElement('style');
        this.style.textContent = css;
        document.head.append(this.style);
        // The game styles sections inside the canvas as flex items.
        root.after(shell);
        this.setOpen(this.open);
    }

    private setOpen(open: boolean) {
        if (!this.panel || !this.toggle) return;
        const hadFocus = document.activeElement === this.toggle;
        this.open = open;
        this.panel.hidden = !open;
        this.toggle.setAttribute('aria-expanded', String(open));
        this.toggle.textContent = open ? 'Original view' : 'Quick view';
        document.body.classList.toggle(overviewClass, open);
        this.dockToggle();
        if (hadFocus) this.toggle.focus({ preventScroll: true });
        if (!open) this.artwork?.close();
    }

    private dockToggle() {
        if (!this.panel || !this.toggle) return;
        const target = this.panel.hidden
            ? this.root?.querySelector(':scope > .playing-zone')
            : this.panel.querySelector(':scope > .jarvis-pachinko-header');
        if (target && this.toggle.parentElement !== target) target.append(this.toggle);
    }

    private getNativeButton(machine: Machine, slot: number, orb: string) {
        if (!machine.choice.hasAttribute('selected')) return null;
        const zone = this.root?.querySelector('.playing-zone');
        if (zone?.getAttribute('type-panel') !== machine.type) return null;
        return Array.from(zone.querySelectorAll<HTMLButtonElement>('#playzone-replace-info .btns-section button[orb_name][index]'))
            .find(button => button.getAttribute('index') === String(slot) && button.getAttribute('orb_name') === orb) ?? null;
    }

    private request(play: Play) {
        if (this.isBusy() || !play.machine.choice.isConnected) return;
        if (this.status) this.status.textContent = '';
        this.pending = play;
        this.publishBusy();
        if (!play.machine.choice.hasAttribute('selected')) play.machine.choice.click();
        this.timeout = window.setTimeout(() => this.finishPlay('This machine is unavailable. Try opening it in the original view.'), 2500);
        this.sync();
    }

    private completePending(machines: Machine[]) {
        const play = this.pending;
        if (!play) return;
        const machine = machines.find(item => item.index === play.machine.index && item.type === play.machine.type);
        const native = machine && this.getNativeButton(machine, play.slot, play.orb);
        if (!native) return;

        const free = isFreeSpin(native);
        const orbs = nativeOrbInfo(native);
        const canPlay = play.payment === 'free' ? free && !orbs : !free && orbs && orbs.cost > 0 && orbs.stock >= orbs.cost;
        if (!canPlay || native.matches(':disabled, .disabled, [aria-disabled="true"]') || this.root?.hasAttribute(cashBusyAttribute)) {
            this.finishPlay('That play option changed. Check the updated balance and try again.');
            return;
        }
        this.clearPending();
        native.click();
        this.publishBusy();
    }

    private clearPending() {
        clearTimeout(this.timeout);
        this.timeout = 0;
        this.pending = null;
    }

    private finishPlay(message: string) {
        this.clearPending();
        this.publishBusy();
        if (this.status) this.status.textContent = message;
        this.queueSync();
    }

    private publishBusy() {
        this.root?.toggleAttribute(busyAttribute, this.pending !== null || this.nativeRequests.size > 0);
    }

    private isBusy() {
        return this.pending !== null || this.nativeRequests.size > 0 || this.root?.hasAttribute(cashBusyAttribute) === true;
    }

    private render(machines: Machine[]) {
        const tbody = this.list!;
        this.artwork?.close();
        tbody.replaceChildren();
        this.buttons = [];
        for (const machine of machines) {
            const row = tbody.insertRow();
            const title = document.createElement('th');
            title.scope = 'row';
            const label = document.createElement('span');
            label.className = 'jarvis-pachinko-label';
            label.textContent = machine.title;
            title.append(label);
            this.addImages(title, machine);
            row.append(title);
            const options = row.insertCell();
            const plays = document.createElement('div');
            plays.className = 'jarvis-pachinko-plays';
            options.append(plays);

            machine.games.forEach((game, slot) => {
                if (!game.orbs_name) return;
                const play = document.createElement('div');
                const button = document.createElement('button');
                const balance = document.createElement('span');
                button.className = 'blue_button_L jarvis-pachinko-play';
                button.type = 'button';
                button.textContent = game.button_type === -1 ? 'Draft' : `×${game.games_number}`;
                button.addEventListener('click', () => {
                    const fresh = listMachines().find(item => item.index === machine.index && item.type === machine.type);
                    const freshGame = fresh?.games[slot];
                    const payment = button.dataset.payment;
                    if (fresh && freshGame?.orbs_name === game.orbs_name && (payment === 'free' || payment === 'orb')) {
                        this.request({ machine: fresh, slot, orb: game.orbs_name, payment });
                    }
                });
                balance.className = 'jarvis-pachinko-balance';
                play.append(button, balance);
                plays.append(play);
                this.buttons.push({ machineIndex: machine.index, slot, button, balance });
            });

            if (machine.type === 'great' || machine.type === 'equipment') {
                const cash = document.createElement('div');
                cash.dataset.jarvisPachinkoCash = machine.type;
                options.append(cash);
            }
        }
    }

    private addImages(title: HTMLTableCellElement, machine: Machine) {
        const artwork = this.artwork;
        if (!machine.images.length || !artwork) return;
        const tools = document.createElement('div');
        tools.className = 'jarvis-pachinko-images';
        machine.images.forEach((url, index) => {
            const label = machine.images.length === 1 ? 'Image' : index === 0 ? 'Banner' : 'Machine image';
            tools.append(artwork.createButton(label, `${machine.title} ${label.toLowerCase()}`, url));
        });
        title.append(tools);
    }

    private sync() {
        const root = document.querySelector<HTMLElement>('#pachinko_whole');
        if (this.root && this.root !== root) this.unmount();
        const machines = listMachines();
        if (!root?.querySelector('.playing-zone') || !machines.length) {
            if (this.panel) this.unmount();
            return;
        }
        if (!this.panel) this.mount(root);
        this.dockToggle();
        const signature = JSON.stringify(machines.map(({ index, type, title, games, images }) =>
            [index, type, title, games.map(game => [game.orbs_name, game.games_number, game.button_type === -1]), images]));
        if (signature !== this.signature) {
            this.signature = signature;
            this.render(machines);
        }
        this.completePending(machines);
        this.publishBusy();
        const busy = this.isBusy();
        for (const { machineIndex, slot, button, balance } of this.buttons) {
            const machine = machines.find(item => item.index === machineIndex)!;
            const game = machine.games[slot];
            const native = this.getNativeButton(machine, slot, game.orbs_name);
            const modelStock = Number(game.orbs);
            const modelFree = game.button_type === 1;
            const observed = this.observedPayments.get(game.orbs_name);
            const fallbackFree = observed?.modelFree === modelFree ? observed.free : modelFree;
            const fallbackStock = observed?.modelStock === modelStock ? observed.stock : modelStock;
            const free = native ? isFreeSpin(native) : fallbackFree;
            const nativeOrbs = native && nativeOrbInfo(native);
            const currencyOnly = native && !free && !native.querySelector('.orb_icon, .orbs-amount');
            const stock = nativeOrbs?.stock ?? (currencyOnly ? 0 : fallbackStock);
            // The game can redraw the current balance before updating the shared machine definitions.
            if (native || observed) this.observedPayments.set(game.orbs_name, { modelStock, modelFree, stock, free });
            const count = Number.isFinite(stock) && stock >= 0 ? stock : null;
            const stockText = count === null ? 'Balance unavailable' : `${count.toLocaleString()} ${count === 1 ? 'orb' : 'orbs'}`;
            const payment = free ? 'Free' : stockText;
            if (balance.textContent !== payment) balance.textContent = payment;
            button.dataset.payment = free ? 'free' : 'orb';
            const canPlay = free ? !nativeOrbs : count !== null && count >= (nativeOrbs?.cost ?? 1) && (!native || !!nativeOrbs);
            button.disabled = busy || !canPlay || Boolean(native?.matches(':disabled, .disabled, [aria-disabled="true"]'));
            button.setAttribute('aria-label', `${machine.title} ${button.textContent}, ${payment}`);
        }
        if (this.toggle) this.toggle.disabled = this.pending !== null;
    }
}
