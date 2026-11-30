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
    team?: LeagueTeam;
}

export type LeagueBattleFighter = LeagueFighter & Required<Pick<LeagueFighter, 'damage' | 'defense' | 'remaining_ego' | 'chance' | 'team'>>;

export interface LeagueTeam {
    caracs: { damage: number; defense: number; ego: number; chance: number };
    total_power: GameId;
    power_display: GameId;
    theme_elements: { ico_url: string; flavor: string }[];
    girls: { skills?: Record<string, { level?: GameId }> }[];
}

export type LeagueMatch = { attacker_won: string; match_points: GameId } | null;

export interface LeagueOpponent {
    player?: LeagueFighter;
    nickname?: string;
    level?: number;
    place?: number | string;
    player_league_points?: number | string;
    change?: string;
    boosters?: { lifetime?: GameId; expiration?: GameId; usages_remaining?: GameId; item?: { identifier?: string } }[];
    match_history?: Record<string, LeagueMatch[] | false>;
    match_history_sorting?: number;
    can_fight?: number;
    power?: number;
    sim?: LeagueSimulation;
}

export interface LeagueSimulation {
    win?: number;
    points?: number[];
    scoreClass?: 'plus' | 'close' | 'minus';
    forSim?: {
        playerTeam: LeagueTeam;
        opponentTeam: LeagueTeam;
        mythicBoosterMultiplier?: number;
        result?: Promise<LeagueSimulationResult>;
        battleTable?: string;
        hasAssumptions?: boolean;
    };
}

export interface LeagueSimulationResult {
    avgPoints: number;
    chance: number;
    alwaysWin: boolean;
    neverWin: boolean;
    minPoints: number;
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
            Helpers: {
                doWhenSelectorAvailable(selector: string, callback: () => void): void;
                getGirlDictionary(): Promise<ReadonlyMap<string, GirlData>>;
                getHref(path: string): string;
                lsGet?(key: string): unknown;
            };
            League?: new (isMainLeague: boolean, hero: LeagueFighter, opponent: LeagueOpponent) => { extract(): unknown };
            Simulator?: new (battlers: unknown) => { run(): LeagueSimulation };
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
        opponent_fighter?: LeagueOpponent;
        hero_data?: LeagueFighter;
        number_reduce?(value: number): string;
        HHBattleSimulator?: {
            simulateFromTeams(player: LeagueTeam, opponent: LeagueTeam, multiplier?: number): Promise<LeagueSimulationResult>;
            simulateFromFightersEx?(mode: 'Full', player: LeagueBattleFighter, opponent: LeagueBattleFighter):
                Promise<LeagueSimulationResult & { pointsTable: number[] }>;
        };
        current_tier_number?: number | string;
        max_league?: number | string;
    }
}
