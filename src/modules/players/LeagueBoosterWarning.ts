import { HHModule } from '../../HHModule';
import { currentPage } from '../../game';
import { settingHelp } from '../../settingsHelp';
import css from './leagueBoosterWarning.css';

export class LeagueBoosterWarning extends HHModule {
    private outline?: HTMLElement;
    private style?: HTMLStyleElement;

    constructor() {
        const baseKey = 'leagueBoosterWarning';
        const configSchema = {
            baseKey,
            default: true,
            label: settingHelp('Booster warning preview', 'Show the pulsing booster warning continuously on League pages while you review its appearance.')
        };
        super({ name: baseKey, configSchema });
    }

    shouldRun() {
        return currentPage === '/leagues.html';
    }

    run() {
        if (this.hasRun || !this.shouldRun()) return;

        this.style = document.createElement('style');
        this.style.textContent = css;
        document.head.append(this.style);

        this.outline = document.createElement('div');
        this.outline.className = 'jarvis-league-booster-warning';
        this.outline.setAttribute('aria-hidden', 'true');
        document.documentElement.append(this.outline);
        this.hasRun = true;
    }

    tearDown() {
        this.outline?.remove();
        this.style?.remove();
        this.outline = undefined;
        this.style = undefined;
        this.hasRun = false;
    }
}
