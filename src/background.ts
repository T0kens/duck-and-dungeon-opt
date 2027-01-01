import OBR from "@owlbear-rodeo/sdk";
import {TURN_METADATA_KEY,isActiveTurn,isTurnCardEnabled,type ActiveTurn,ITEM_ACTIVE_KEY,PLAYER_COMBAT_STATS_DATA_KEY} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
import {syncActiveTurnMarker} from "./active-turn-marker";
import {openTurnOverlay,closeTurnOverlay,disposeTurnOverlay} from "./turn-overlay";
import {syncPlayerHpBars} from "./hp-bar-renderer";
import {syncConditionBadges} from "./condition-badge-renderer";
import {resetSceneCache} from "./scene-cache";
import {migrateGmLocalCombatStatsToShared,syncCombatStatCopies} from "./combat-runtime";
import {needsCombatStatsSync} from "./combat-stats";
import {SceneStore} from "./scene-store";
import {syncInitiativeFlags} from "./initiative-service";
import {INITIATIVE_KEY,readInitiative,findInitiativeCopies} from "./initiative-model";

const sceneStore=new SceneStore();
let markerSignature="";
let initiativeSignature:string|null=null;
let initiativeState=readInitiative(undefined);
let copySyncPending=false;
let statIds:Record<string,unknown>={};
let statIdsSignature="";
let statSyncPending=false;
let statSyncAgain=false;
function requestStatSync(){
 if(statSyncPending){statSyncAgain=true;return;}
 statSyncPending=true;
 void syncCombatStatCopies().catch(error=>console.warn("Combat stat copy sync failed",error))
  .finally(()=>{
   statSyncPending=false;
   if(statSyncAgain){statSyncAgain=false;requestStatSync();}
  });
}
let cardEnabled:boolean|null=null;

let offMeta:(()=>void)|undefined;
let offItems:(()=>void)|undefined;
let activeTurn:ActiveTurn|null=null;
let hpSyncFrame=0;
let latestSceneItems: import("@owlbear-rodeo/sdk").Item[] | undefined;
let sceneReadyGeneration=0;
let lastHpEventLogAt=0;
let hpSceneEventCount=0;

// Lightweight snapshot for local renderers: avoids deep-cloning every drawing/prop/text item on drag frames.
function snapshotSceneItems(items: import("@owlbear-rodeo/sdk").Item[]): import("@owlbear-rodeo/sdk").Item[] {
 const result: import("@owlbear-rodeo/sdk").Item[] = [];
 for (const item of items) {
  if (item.layer === "ATTACHMENT" || item.type !== "IMAGE") continue;
  const img = item as import("@owlbear-rodeo/sdk").Image;
  result.push({
   id: img.id,
   name: img.name,
   type: img.type,
   layer: img.layer,
   visible: img.visible,
   locked: img.locked,
   zIndex: img.zIndex,
   rotation: img.rotation,
   position: { x: img.position.x, y: img.position.y },
   scale: { x: img.scale.x, y: img.scale.y },
   createdUserId: img.createdUserId,
   lastModified: img.lastModified,
   lastModifiedUserId: img.lastModifiedUserId,
   image: { url: img.image.url, width: img.image.width, height: img.image.height, mime: img.image.mime },
   grid: { dpi: img.grid.dpi, offset: { x: img.grid.offset.x, y: img.grid.offset.y } },
   metadata: img.metadata ? JSON.parse(JSON.stringify(img.metadata)) : {}
  } as import("@owlbear-rodeo/sdk").Item);
 }
 return result;
}

// Coalesce high-frequency Token drag/resize events to one stat render per frame.
function requestHpSyncOnNextFrame(){
 if(hpSyncFrame)return;
 hpSyncFrame=window.requestAnimationFrame(()=>{
  hpSyncFrame=0;
  const snapshot=latestSceneItems;
  latestSceneItems=undefined;
  void syncPlayerHpBars(snapshot);
  void syncConditionBadges(snapshot);
 });
}

async function syncOverlay(meta?:Record<string,unknown>){
 const m=meta??await OBR.scene.getMetadata();
 const turn=m[TURN_METADATA_KEY];
 if(isTurnCardEnabled(m)&&isActiveTurn(turn))await openTurnOverlay(turn);
 else await closeTurnOverlay();
}

async function syncTokenFlags(previous:ActiveTurn|null,next:ActiveTurn|null){
 if(!next||next.updatedBy!==OBR.player.id)return;
 const ids=[...new Set([previous?.tokenId,next.tokenId].filter((id):id is string=>!!id))];
 void OBR.scene.items.updateItems(ids,drafts=>{
  for(const draft of drafts){
   draft.metadata??={};
   if(draft.id===next.tokenId)draft.metadata[ITEM_ACTIVE_KEY]=true;
   else delete draft.metadata[ITEM_ACTIVE_KEY];
  }
 }).catch(error=>console.warn("Could not synchronize turn token flags",error));
}

async function sceneReady(ready:boolean){
 ++sceneReadyGeneration;
 const generation=sceneReadyGeneration;
 offMeta?.();offItems?.();offMeta=undefined;offItems=undefined;
 if(hpSyncFrame)window.cancelAnimationFrame(hpSyncFrame);
 hpSyncFrame=0;
 latestSceneItems=undefined;
 markerSignature="";
 initiativeSignature=null;
 initiativeState=readInitiative(undefined);
 statIds={};
 statIdsSignature="";
 cardEnabled=null;
 if(!ready){
  sceneStore.end();
  activeTurn=null;
  resetSceneCache();
  void syncActiveTurnMarker(null,null);
  void disposeTurnOverlay();
  return;
 }
 const storeGeneration=sceneStore.begin();
 let metadataEvents=0;
 let itemEvents=0;
 const applyMetadata=(next:Record<string,unknown>)=>{
  if(generation!==sceneReadyGeneration)return;
  const value=next[TURN_METADATA_KEY];
  const nextTurn=isActiveTurn(value)?{...value}:null;
  const previous=activeTurn;
  activeTurn=nextTurn;
  const enabled=isTurnCardEnabled(next);
  if(enabled!==cardEnabled){cardEnabled=enabled;void syncOverlay(next);}
  initiativeState=readInitiative(next[INITIATIVE_KEY]);
  const sharedStats=next[PLAYER_COMBAT_STATS_DATA_KEY];
  statIds=sharedStats && typeof sharedStats==="object" ? sharedStats as Record<string,unknown> : {};
  const nextStatIdsSignature=JSON.stringify(Object.keys(statIds).sort());
  if(nextStatIdsSignature!==statIdsSignature){
   statIdsSignature=nextStatIdsSignature;
   requestStatSync();
  }
  const membership=JSON.stringify(initiativeState.order);
  if(membership!==initiativeSignature){
   initiativeSignature=membership;
   void syncInitiativeFlags().catch(error=>{initiativeSignature=null;console.warn("Initiative membership sync failed",error);});
  }
  if(previous?.tokenId!==nextTurn?.tokenId || previous?.updatedAt!==nextTurn?.updatedAt){
   markerSignature="";
   void syncActiveTurnMarker(previous,nextTurn);
   void syncTokenFlags(previous,nextTurn);
   void syncOverlay(next);
  }
  void syncPlayerHpBars();
  void syncConditionBadges();
 };
 offMeta=OBR.scene.onMetadataChange(next=>{
  metadataEvents++;
  applyMetadata(next);
 });
 offItems=OBR.scene.items.onChange(items=>{
  if(!sceneStore.isCurrent(storeGeneration))return;
  itemEvents++;
  sceneStore.replace(items);
  if(needsCombatStatsSync(statIds,items))requestStatSync();
  if(!copySyncPending && findInitiativeCopies(initiativeState,items).length){
   copySyncPending=true;
   void syncInitiativeFlags().catch(error=>console.warn("Initiative copy sync failed",error))
    .finally(()=>{copySyncPending=false;});
  }
  latestSceneItems=snapshotSceneItems(items);
  const token=activeTurn?sceneStore.get(activeTurn.tokenId):undefined;
  const signature=token?JSON.stringify([token.id,token.position,token.rotation,token.scale,token.zIndex,token.visible]):"";
  if(token && signature!==markerSignature){
   markerSignature=signature;
   void syncActiveTurnMarker(activeTurn,activeTurn);
  }
  const observed=activeTurn;
  void clearTurnIfTokenWasDeleted(items,observed).catch(error=>console.warn("Turn reconciliation failed",error));
  requestHpSyncOnNextFrame();
 });
 const [meta,initialItems]=await Promise.all([OBR.scene.getMetadata(),OBR.scene.items.getItems()]);
 if(generation!==sceneReadyGeneration)return;
 if(itemEvents===0)sceneStore.replace(initialItems);
 if(metadataEvents===0)applyMetadata(meta);
 if(await OBR.player.getRole()==="GM" && generation===sceneReadyGeneration){
  try{
   await migrateGmLocalCombatStatsToShared();
   await syncCombatStatCopies();
  }catch(error){console.warn("Could not initialize shared combat stats",error);}
 }
}

OBR.onReady(async()=>{
 window.addEventListener("storage",()=>void syncPlayerHpBars());
 await registerContextMenu();
 OBR.scene.onReadyChange(ready=>void sceneReady(ready));
 if(await OBR.scene.isReady())await sceneReady(true);
});
