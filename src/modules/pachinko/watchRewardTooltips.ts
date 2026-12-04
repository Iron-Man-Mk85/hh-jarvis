const rewardSlotSelector = '#rewards_popup #reward_holder .slot';

export function watchRewardTooltips() {
    let reward: Element | null = null;
    const tooltips = new Set<Element>();

    const observer = new MutationObserver(records => {
        if (!reward?.getClientRects().length || getComputedStyle(reward).visibility !== 'visible') {
            for (const tooltip of tooltips) tooltip.remove();
            stopWatching();
            return;
        }

        if (!reward.matches(':hover')) return;
        for (const { target, addedNodes } of records) {
            if (target !== document.body) continue;
            for (const node of addedNodes) {
                if (node instanceof Element && node.matches('.hh_tooltip_new')) tooltips.add(node);
            }
        }
    });

    function stopWatching() {
        observer.disconnect();
        tooltips.clear();
        reward = null;
    }

    function onRewardHover(event: MouseEvent) {
        const slot = event.target instanceof Element && event.target.closest(rewardSlotSelector);
        if (!slot || slot === reward) return;
        const layer = slot.closest('#common-popups, #popups, #sliding-popups');
        if (!layer) return;

        stopWatching();
        reward = slot;
        // The game mounts tooltips on the body, outside the popup that owns the reward.
        observer.observe(document.body, { childList: true });
        observer.observe(layer, {
            childList: true, subtree: true, attributes: true,
            attributeFilter: ['class', 'style', 'hidden']
        });
    }

    document.addEventListener('mouseover', onRewardHover, true);
    return () => {
        document.removeEventListener('mouseover', onRewardHover, true);
        stopWatching();
    };
}
