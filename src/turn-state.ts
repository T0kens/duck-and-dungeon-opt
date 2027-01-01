import OBR from "@owlbear-rodeo/sdk";
import type {Item} from "@owlbear-rodeo/sdk";
import {ITEM_ACTIVE_KEY,TURN_METADATA_KEY,type ActiveTurn,isActiveTurn,isTurnCardEnabled} from "./constants";
import {getTokenDisplayName} from "./token-name";
import {openTurnOverlay,closeTurnOverlay} from "./turn-overlay";
import {shouldClearTurn} from "./turn-reconciliation";

export async function readActiveTurn():Promise<ActiveTurn|null>{
  const m=await OBR.scene.getMetadata();
  const v=m[TURN_METADATA_KEY];
  return isActiveTurn(v)?v:null;
}

export async function activateTurn(item:Item){
  const turn:ActiveTurn={
    tokenId:item.id,
    name:getTokenDisplayName(item),
    imageUrl:(item as Item&{image?:{url?:string}}).image?.url??"",
    ownerId:item.createdUserId,
    active:true,
    updatedAt:Date.now(),
    updatedBy:OBR.player.id
  };

  // Optimistic local feedback: start visual work before any shared-scene request.
  const metadata = await OBR.scene.getMetadata();
  if (isTurnCardEnabled(metadata)) void openTurnOverlay(turn);


  // Publish the turn immediately. Token flags are synchronized asynchronously
  // by the background listener so they cannot delay the visual response.
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:turn});
}

export async function endTurn(id:string, skipTracker = false){
  const current=await readActiveTurn();
  if(current?.tokenId!==id)return;
  if (!skipTracker) {
    const { readInitiativeState, advanceInitiative } = await import("./initiative-service");
    if ((await readInitiativeState()).order.includes(id)) {
      await advanceInitiative(id);
      return;
    }
  }
  // The context-menu filter already ensures this is the active token.
  // Close the local card immediately; publish the shared state in parallel.
  void closeTurnOverlay();
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
  void OBR.scene.items.updateItems([id],drafts=>{
    for(const draft of drafts){
      draft.metadata??={};
      delete draft.metadata[ITEM_ACTIVE_KEY];
    }
  }).catch(()=>undefined);
}

export async function clearTurnIfTokenWasDeleted(items:Item[], observed:ActiveTurn|null){
  if(!observed || items.some(i=>i.id===observed.tokenId))return;
  const current=await readActiveTurn();
  if(!shouldClearTurn(observed,current,false))return;
  // Recheck the live scene rather than relying on a delayed event snapshot.
  const live=await OBR.scene.items.getItems([observed.tokenId]);
  if(live.length)return;
  const latest=await readActiveTurn();
  if(shouldClearTurn(observed,latest,false))
    await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
}
