export const TURN_METADATA_KEY="com.duck-and-dungeon-opt/active-turn";
export const TURN_CARD_ENABLED_KEY="com.duck-and-dungeon-opt/turn-card-enabled";
export function isTurnCardEnabled(metadata: Record<string, unknown>): boolean {
  return metadata[TURN_CARD_ENABLED_KEY] !== false;
}
export const ITEM_ACTIVE_KEY="com.duck-and-dungeon-opt/is-active";
export const CONTEXT_MENU_ID="com.duck-and-dungeon-opt/context-menu";
export const OVERLAY_MODAL_ID="com.duck-and-dungeon-opt/turn-overlay";
export const CONDITION_MODAL_ID="com.duck-and-dungeon-opt/conditions";
export const CONDITIONS_KEY="com.duck-and-dungeon-opt/conditions";
export const CUSTOM_CONDITIONS_KEY="com.duck-and-dungeon-opt/custom-conditions";
export const STANDARD_CONDITION_COLORS_KEY="com.duck-and-dungeon-opt/standard-condition-colors";
export const STANDARD_CONDITION_ICONS_KEY="com.duck-and-dungeon-opt/standard-condition-icons";
export const CONDITION_DISPLAY_KEY="com.duck-and-dungeon-opt/show-condition-badges";
export const CONDITION_BADGE_KEY="com.duck-and-dungeon-opt/condition-badge";
export const ACTIVE_TURN_MARKER_KEY="com.duck-and-dungeon-opt/active-turn-marker";
export const COMBAT_SCENE_ID_KEY="com.duck-and-dungeon-opt/combat-scene-id";
export const PLAYER_HP_BAR_VISIBILITY_KEY="com.duck-and-dungeon-opt/show-hp-bar-to-players";
export const PLAYER_HP_NUMBERS_VISIBILITY_KEY="com.duck-and-dungeon-opt/show-hp-numbers";
export const PLAYER_HP_BAR_DATA_KEY="com.duck-and-dungeon-opt/player-hp-bars";
export const PLAYER_AC_DATA_KEY="com.duck-and-dungeon-opt/player-ac-values";
export interface ActiveTurn {tokenId:string;name:string;imageUrl:string;ownerId:string;active:true;updatedAt:number;updatedBy:string;}
export interface PlayerCondition {id:string;name:string;color:string;icon:string;custom?:boolean;defaultColor?:string;}
export function isActiveTurn(v:unknown):v is ActiveTurn {return !!v && typeof v==="object" && (v as ActiveTurn).active===true && typeof (v as ActiveTurn).tokenId==="string";}

export const PLAYER_COMBAT_STATS_DATA_KEY="com.duck-and-dungeon-opt/player-combat-stats";
export const PLAYER_COMBAT_STATS_EDIT_KEY="com.duck-and-dungeon-opt/allow-player-combat-stats-edit";

export const PLAYER_HEIGHT_DATA_KEY="com.duck-and-dungeon-opt/player-height-values";
