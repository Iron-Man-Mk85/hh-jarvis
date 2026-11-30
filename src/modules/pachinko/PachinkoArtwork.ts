export class PachinkoArtwork {
    private readonly bubble = document.createElement('div');
    private readonly image = document.createElement('img');
    private readonly open = document.createElement('a');
    private anchor: HTMLButtonElement | null = null;
    private timeout = 0;
    private pinned = false;

    constructor(private readonly announce: (message: string) => void) {
        this.bubble.id = 'jarvis-pachinko-artwork';
        this.bubble.hidden = true;
        this.bubble.setAttribute('role', 'group');
        this.bubble.setAttribute('aria-label', 'Pachinko artwork preview');
        if (typeof this.bubble.showPopover === 'function') this.bubble.setAttribute('popover', 'manual');

        const page = getComputedStyle(document.body);
        this.bubble.style.backgroundColor = page.backgroundColor;
        this.bubble.style.backgroundImage = page.backgroundImage;
        this.open.textContent = 'Open image ↗';
        this.open.target = '_blank';
        this.open.rel = 'noopener';
        this.bubble.append(this.image, this.open);
        document.body.append(this.bubble);

        this.image.addEventListener('load', this.position);
        this.bubble.addEventListener('pointerenter', this.cancelClose);
        this.bubble.addEventListener('pointerleave', this.scheduleClose);
        this.bubble.addEventListener('focusin', this.cancelClose);
        this.bubble.addEventListener('focusout', this.scheduleClose);
        this.image.addEventListener('contextmenu', event => {
            event.stopPropagation();
            this.pinned = true;
            this.cancelClose();
        });
        document.addEventListener('pointerdown', this.closeOutside, true);
        document.addEventListener('keydown', this.closeOnEscape);
        window.addEventListener('resize', this.position);
        window.addEventListener('scroll', this.position, true);
    }

    createButton(label: string, description: string, url: string) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'jarvis-pachinko-art-button';
        button.textContent = label;
        button.setAttribute('aria-label', `${description}, preview or copy link`);
        button.setAttribute('aria-controls', this.bubble.id);
        button.setAttribute('aria-expanded', 'false');
        const show = () => this.show(button, description, url);
        button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
        button.addEventListener('focus', show);
        button.addEventListener('pointerleave', this.scheduleClose);
        button.addEventListener('blur', this.scheduleClose);
        button.addEventListener('click', async () => {
            show();
            try {
                await navigator.clipboard.writeText(url);
                this.announce(`${label} link copied.`);
            } catch {
                this.announce('Copy failed. You can right-click the preview image to copy its address.');
            }
        });
        return button;
    }

    close() {
        this.cancelClose();
        this.anchor?.setAttribute('aria-expanded', 'false');
        this.anchor = null;
        this.pinned = false;
        if (this.bubble.hasAttribute('popover') && this.bubble.matches(':popover-open')) this.bubble.hidePopover();
        this.bubble.hidden = true;
    }

    destroy() {
        this.close();
        this.bubble.remove();
        document.removeEventListener('pointerdown', this.closeOutside, true);
        document.removeEventListener('keydown', this.closeOnEscape);
        window.removeEventListener('resize', this.position);
        window.removeEventListener('scroll', this.position, true);
    }

    private show(button: HTMLButtonElement, description: string, url: string) {
        this.cancelClose();
        if (this.anchor !== button) {
            this.anchor?.setAttribute('aria-expanded', 'false');
            this.anchor = button;
            this.pinned = false;
            button.setAttribute('aria-expanded', 'true');
            this.image.alt = description;
            this.image.src = url;
            this.open.href = url;
        }
        this.bubble.hidden = false;
        if (this.bubble.hasAttribute('popover') && !this.bubble.matches(':popover-open')) this.bubble.showPopover();
        this.position();
    }

    private readonly position = () => {
        if (!this.anchor || this.bubble.hidden) return;
        const anchor = this.anchor.getBoundingClientRect();
        if (!anchor.width || anchor.bottom <= 0 || anchor.top >= innerHeight) {
            this.close();
            return;
        }
        const edge = 8;
        const gap = 3;
        const { offsetWidth, offsetHeight } = this.bubble;
        const above = anchor.top - offsetHeight - gap;
        const below = anchor.bottom + gap;
        const top = above >= edge ? above : below;
        this.bubble.style.top = Math.max(edge, Math.min(top, innerHeight - offsetHeight - edge)) + 'px';
        this.bubble.style.left = Math.max(edge, Math.min(anchor.left, innerWidth - offsetWidth - edge)) + 'px';
    };

    private readonly cancelClose = () => {
        clearTimeout(this.timeout);
        this.timeout = 0;
    };

    private readonly scheduleClose = () => {
        this.cancelClose();
        this.timeout = window.setTimeout(() => {
            if (this.anchor && !this.pinned && !this.anchor.matches(':hover, :focus') &&
                !this.bubble.matches(':hover, :focus-within')) this.close();
        }, 240);
    };

    private readonly closeOutside = (event: PointerEvent) => {
        if (this.anchor && event.target instanceof Node && !this.anchor.contains(event.target) && !this.bubble.contains(event.target)) this.close();
    };

    private readonly closeOnEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape') this.close();
    };
}
