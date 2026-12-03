import type { HHModule } from './HHModule';
import type { GameReward, RewardArt, RewardResponse } from './modules/art-preview/gameArt';
import type { GirlAnimationRenderer } from './modules/art-preview/spinePreview';
import type { MissionData } from './modules/activities/missionRefresh';

type GameId = number | string;

export interface GirlData {
    name?: string;
    rarity?: string;
    grade?: number;
    shards?: number;
}

export interface EventRewardSource {
    name?: string;
    group?: { name?: string; id?: GameId | null };
    anchor_source?: { url?: string };
    sentence?: string;
}

export interface EventReward extends RewardArt {
    own?: boolean;
    source?: EventRewardSource;
    source_list?: Record<string, EventRewardSource[] | undefined>;
}

export interface PathEventTier {
    num_step: number;
    rewards?: Partial<Record<'free' | 'locked', {
        reward?: { girls?: EventReward[]; shards?: EventReward[] };
    }>>;
}

export interface LoveRaid {
    id_raid: GameId;
    id_girl: GameId;
    id_announcement_type?: GameId;
    announcement_type_name?: 'full' | 'partial' | 'none';
    all_is_owned?: boolean;
    background_id?: GameId;
    event_name?: string;
    start_datetime?: string;
    end_datetime?: string;
    event_duration_seconds: number | string;
    status?: string;
    raid_module_type?: string;
    raid_module_pk?: GameId;
    girl_data?: RewardArt & { nb_grades?: number | string; grade_skins?: unknown[] };
}

export interface ContestData {
    id_contest: GameId;
    category_type?: string;
    name?: string;
    title?: string;
    participants?: Record<string, { nickname?: string; id_member: GameId }>;
}

interface HeroData {
    infos?: { id?: GameId };
}

export interface LeagueFighter {
    id_fighter?: GameId;
    nickname?: string;
    level?: GameId;
    ico?: string;
    damage?: number;
    defense?: number;
    remaining_ego?: number;
    chance?: number;
    hasAME?: boolean;
    team?: LeagueTeam;
}

export interface LeagueTeam {
    id_team?: GameId;
    theme?: string;
    caracs: { damage: number; defense: number; ego: number; chance: number };
    total_power: GameId;
    power_display: GameId;
    theme_elements: { ico_url: string; flavor: string; domination?: string }[];
    girls: { skills?: Record<string, { level?: GameId }> }[];
}

export interface LeagueSimResult {
    avgPoints: number;
    chance: number;
    minPoints: number;
    alwaysWin: boolean;
    neverWin: boolean;
}

interface LeagueSimContext {
    playerTeam?: LeagueTeam;
    opponentTeam?: LeagueTeam;
    mythicBoosterMultiplier?: number;
}

export interface LeagueLegacyResult {
    points?: Record<string, number>;
    win?: number;
    scoreClass?: string;
    forSim?: LeagueSimContext;
}

export type LeagueMatch = { attacker_won: string; match_points: GameId } | null;

export interface LeagueBooster {
    lifetime?: GameId;
    expiration?: GameId;
    usages_remaining?: GameId;
    item?: { rarity?: string; duration?: GameId; default_usages?: GameId };
}

export interface LeagueOpponent {
    player?: LeagueFighter;
    nickname?: string;
    level?: number;
    place?: number | string;
    player_league_points?: number | string;
    change?: string;
    country?: string;
    country_text?: string;
    boosters?: LeagueBooster[];
    match_history?: Record<string, LeagueMatch[] | false>;
    match_history_sorting?: number;
    can_fight?: number;
    power?: number;
    sim?: LeagueLegacyResult;
}

interface GameAjax {
    hh_ajax?(params: { action: 'get_girl'; id_girl: string }): { promise(): Promise<RewardResponse> };
}

declare global {
    const love_raids: LoveRaid[] | undefined;
    const GT: { design?: Record<string, string> } | undefined;
    const IMAGES_URL: string | undefined;
    const hh_prices: { daily_missions_cost_per_minute?: number } | undefined;
    const number_format_lang: ((value: number) => string) | undefined;

    interface Window extends GameAjax {
        $?: JQueryStatic;
        GT?: typeof GT;
        hhPlusPlusConfig?: {
            registerGroup(group: { key: string; name: string }): void;
            registerModule(module: HHModule): void;
            loadConfig(): void;
            runModules(): void;
        };
        HHPlusPlus: {
            League?: new (main?: boolean, player?: LeagueFighter, opponent?: LeagueOpponent) => {
                extract(): unknown;
                display(result: LeagueLegacyResult): void;
            };
            Simulator?: new (matchup: unknown) => { run(): LeagueLegacyResult };
            Helpers: {
                doWhenSelectorAvailable(selector: string, callback: () => void): void;
                getGirlDictionary(): Promise<ReadonlyMap<string, GirlData>>;
                getHref(path: string): string;
                lsGet?(key: string): unknown;
            };
        };
        HHBattleSimulator?: {
            simulateFromTeams(player: LeagueTeam, opponent: LeagueTeam, multiplier: number): Promise<LeagueSimResult>;
        };
        contests?: {
            active?: ContestData[] | Record<string, ContestData>;
            finished?: ContestData[] | Record<string, ContestData>;
        };
        player_missions?: MissionData[];
        next_update?: number;
        event_girls?: EventReward[];
        event_data?: {
            identifier?: string;
            girls?: EventReward[];
            path_of_attraction?: { name?: string; tiers?: Record<string, PathEventTier> };
        };
        path_girls?: RewardArt[];
        seasons_girls?: RewardArt[];
        leagues_girl?: RewardArt | null;
        girls?: GameReward[];
        girls_data_list?: GameReward[];
        penta_drill_data?: {
            girl_data?: RewardArt;
            pass_reminder?: { penta_drill_pass?: { season_girls?: RewardArt[] }[] };
        };
        Hero?: HeroData;
        shared?: {
            general?: GameAjax & {
                hero_page_popup?(options: { id: number; profile_fallback: boolean }): void;
                getDocumentHref?(path: string): string;
                disableButtonIfNotEnoughKobans?(): void;
            };
            timer?: { format_time_short?(seconds: number): string };
            reward?: { newReward?: {
                multipleSlot?(rewards: unknown[], size: string): string;
                slot?(reward: unknown, size: string): string;
            } };
            Hero?: HeroData;
            girl_animation?: GirlAnimationRenderer;
        };
        opponents_list?: LeagueOpponent[];
        number_reduce?(value: number): string;
        current_tier_number?: number | string;
        max_league?: number | string;
    }
}
