import { settingHelp } from '../../settingsHelp';
import { HHModule } from '../../HHModule';
import { currentPage } from '../../game';
import type { GirlData, LoveRaid } from '../../game-types';
import { lsGet, lsSet, lsRm } from '../../storage';
import { getGirlDictionary, getLoveRaids } from './gameData';

type RaidCopyButton = HTMLButtonElement & { _boundCopyKeyHandler?: (event: KeyboardEvent) => void };

function getRaidGirlName(name: string | undefined) {
    const label = name?.trim();
    return label?.toLowerCase() === 'mysterious girl' ? undefined : label;
}

export class LoveRaidsParser extends HHModule {
    private button: RaidCopyButton | null = null;
    private observer: MutationObserver | null = null;
    private feedback: HTMLSpanElement | null = null;
    private feedbackTimer?: number;

    /*
    * Raid ID, Announcement Type, Background ID, Event Name, Start Datetime,
    * End Datetime, Duration, Raid Status, Source, Girl ID,
    * Girl Name, Rarity, Max Grade, First Appearance, Source ID,
    * Has Skin(s)
    */
    constructor() {
        const baseKey = 'loveRaidsParser'
        const configSchema = {
            baseKey,
            default: false,
            label: settingHelp("Love Raids export", "Add a button to copy new raids in a spreadsheet-ready format.")
        }
        super({name: baseKey, configSchema});
    }

    shouldRun() {
        return currentPage.includes('/love-raids.html')
    }

    capitalizeFirst(str: string) {
        return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
    }

    getAnnouncementType(type: LoveRaid['id_announcement_type']) {
        switch (type) {
            case 1: return "Full";
            case 2: return "Partial";
            case 3: return "None";
            default: return "Unknown";
        }
    }

    getSourceID(event: LoveRaid) {
        const source_id = Number(event.raid_module_pk);
        switch (event.raid_module_type) {
            case 'season': return 0;
            case 'champion': return Number.isFinite(source_id) ? source_id : -2;
            case 'troll': return Number.isFinite(source_id) ? source_id + 10 : -2;
            default: return -1;
        }
    }

    girlHasSkins(event: LoveRaid) {
        const hasSkins = Array.isArray(event?.girl_data?.grade_skins) && event.girl_data.grade_skins.length > 0;
        if (hasSkins) {
            return "X";
        } else return "O";
    }

    formatEventRow(event: LoveRaid, girlDict: ReadonlyMap<string, GirlData> | null) {
        const durationHours = Math.floor(Number(event.event_duration_seconds) / 3600);
        const duration = `${durationHours} hours`;

        const girl = girlDict?.get(String(event.id_girl)) || {};
        const name = getRaidGirlName(girl.name) || getRaidGirlName(event.girl_data?.name) || 'Unknown';
        const rarity = event.girl_data?.rarity || girl.rarity || 'N/A';
        const grade = event.girl_data?.nb_grades ?? girl.grade ?? 0;

        return [
            event.id_raid,
            this.getAnnouncementType(event.id_announcement_type),
            event.background_id,
            event.event_name,
            event.start_datetime,
            event.end_datetime,
            duration,
            event.status,
            event.raid_module_type,
            event.id_girl,
            name,
            this.capitalizeFirst(rarity),
            grade,
            "", // one blank tab reserved for first appearance in GSheets
            this.getSourceID(event),
            this.girlHasSkins(event)
        ].join("\t");
    }

    async copyToClipboard(text: string) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            console.warn('Clipboard API failed, using execCommand fallback:', err);
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            try {
                return document.execCommand('copy');
            } catch (err) {
                return false;
            } finally {
                textarea.remove();
            }
        }
    }

    async handleCopyClick(evt: MouseEvent, button: RaidCopyButton) {
        const storageKey = 'LastSavedRaidID';

        // Shift + Ctrl + Click → clear stored ID
        if (evt.shiftKey && evt.ctrlKey) {
            if (!confirm('⚠️ Do you want to clear the saved last raid ID for this site?')) return;
            lsRm(storageKey);
            return 'Saved Raid ID cleared';
        }

        // Load raids
        const localLoveRaids = getLoveRaids();
        if (!localLoveRaids.length) return 'No raid data on this page';

        let lastSavedIdNumber = parseInt(String(lsGet(storageKey)), 10);

        // If Shift is held OR no saved ID exists → ask again
        if (isNaN(lastSavedIdNumber) || evt.shiftKey) {
            const lastSavedId = prompt('Please enter the last saved ID:');
            if (lastSavedId === null) return;
            lastSavedIdNumber = parseInt(lastSavedId, 10);

            if (isNaN(lastSavedIdNumber)) return 'Invalid Raid ID';
        }

        // Filter new events
        const filteredData = localLoveRaids.filter(event => Number(event.id_raid) > lastSavedIdNumber);
        if (!filteredData.length) return `No raids after ID ${lastSavedIdNumber}`;

        const girlDict = await getGirlDictionary();
        if (this.button !== button) return;
        if (!girlDict && filteredData.some(({ girl_data }) => !getRaidGirlName(girl_data?.name) || !girl_data?.rarity || girl_data.nb_grades == null)) {
            return 'HH++ raid details unavailable. Saved ID kept.';
        }

        const formattedData = filteredData.map(event => this.formatEventRow(event, girlDict)).join("\n");

        if (!await this.copyToClipboard(formattedData)) return 'Copy failed. Saved ID kept.';
        if (this.button !== button) return;

        // Save highest ID
        const maxId = Math.max(...filteredData.map(e => Number(e.id_raid)));
        lsSet(storageKey, maxId);

        return `${filteredData.length} ${filteredData.length === 1 ? 'raid' : 'raids'} copied`;
    }

    private showCopyFeedback(message: string) {
        const feedback = this.feedback;
        if (!feedback) return;
        clearTimeout(this.feedbackTimer);
        feedback.textContent = message;
        this.feedbackTimer = window.setTimeout(() => { feedback.textContent = ''; }, 4500);
    }

    createCopyButton() {
        const button: RaidCopyButton = document.createElement('button');
        button.type = 'button';
        button.classList.add('reminder-copy', 'blue_button_L');
        button.style.cssText = `
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-sizing: border-box;
            width: 32px !important;
            min-width: 0 !important;
            height: 32px !important;
            min-height: 0 !important;
            padding: 0 !important;
            border-radius: 50% !important;
            margin-left: 10px;
            cursor: pointer;
            position: absolute;
            right: 4.5rem;
            top: 0.2rem;
            font-size: 18px;
            line-height: 1;
            transition: background 0.2s ease;
        `;
        button.setAttribute('tooltip', '');

        const _boundCopyKeyHandler = (e: KeyboardEvent) => this.updateCopyButton(e, button);
        window.addEventListener('keydown', _boundCopyKeyHandler);
        window.addEventListener('keyup', _boundCopyKeyHandler);
        // store handler reference so callers can remove listeners if button is removed later
        button._boundCopyKeyHandler = _boundCopyKeyHandler;
        button.onclick = async (e) => {
            if (button.disabled) return;
            button.disabled = true;
            try {
                const message = await this.handleCopyClick(e, button);
                if (message && this.button === button) this.showCopyFeedback(message);
            } catch {
                if (this.button === button) this.showCopyFeedback('Could not finish exporting raids');
            } finally {
                button.disabled = false;
            }
        };
        this.updateCopyButton({ shiftKey: false, ctrlKey: false }, button);
        return button;
    }

    updateCopyButton(e: Pick<KeyboardEvent, 'shiftKey' | 'ctrlKey'>, button: HTMLElement) {
        let buttonTitle = '';
        if (e.shiftKey && e.ctrlKey) {
            button.style.background = "linear-gradient(180deg, #ff6666 0, #aa0000 100%)"; // red
            button.style.boxShadow = '0 3px rgba(13, 22, 25, .35), inset 0 3px #ffc2c2';
            button.textContent = '🗑️';
            buttonTitle = 'Shift + Ctrl + Click = clear saved ID';
            button.setAttribute('hh_title', buttonTitle);
        } else if (e.shiftKey) {
            button.style.background = "linear-gradient(180deg, #ffdd66 0, #cc9900 100%)"; // yellow
            button.style.boxShadow = '0 3px rgba(13, 22, 25, .35), inset 0 3px #fff0b3';
            button.textContent = '✏️';
            buttonTitle = 'Shift + Click = prompt for ID.';
            button.setAttribute('hh_title', buttonTitle);
        } else {
            button.style.background = ''; // use the game button fill
            button.style.boxShadow = '';
            button.textContent = '📋';
            buttonTitle = 'Click = copy new raids. Shift / Shift + Ctrl available.';
            button.setAttribute('hh_title', buttonTitle);
        }
    }

    insertButton() {
        const notificationButton = document.querySelector('#love-raids .button-notification-action.notif_button_s');
        if (!notificationButton || this.button?.isConnected) return;
        this.button ??= this.createCopyButton();
        if (!this.feedback) {
            this.feedback = document.createElement('span');
            this.feedback.className = 'jarvis-raid-copy-feedback';
            this.feedback.setAttribute('role', 'status');
        }
        notificationButton.before(this.feedback, this.button);
    }

    run() {
        if (this.hasRun || !this.shouldRun()) {return}

        this.hasRun = true;
        this.observer = new MutationObserver(() => this.insertButton());
        this.observer.observe(document.querySelector('#love-raids') ?? document.body, { childList: true, subtree: true });
        this.insertButton();
    }

    tearDown() {
        this.observer?.disconnect();
        this.observer = null;
        const handler = this.button?._boundCopyKeyHandler;
        if (handler) {
            window.removeEventListener('keydown', handler);
            window.removeEventListener('keyup', handler);
        }
        this.button?.remove();
        this.button = null;
        clearTimeout(this.feedbackTimer);
        this.feedback?.remove();
        this.feedback = null;
        this.hasRun = false;
    }
}
