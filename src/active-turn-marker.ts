import OBR from "@owlbear-rodeo/sdk";
import {markerGeometry} from "./marker-geometry";
import type {Image, Item} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const markerPrefix = "duck-and-dungeon-opt-turn-corner-";
const markerId = (tokenId: string) => `${markerPrefix}${tokenId}`;

async function removeLegacySharedMarker(tokenId: string) {
  try {
    const attachments = await OBR.scene.items.getItemAttachments([tokenId]);
    const legacy = attachments.filter(item =>
      item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true ||
      item.id.startsWith(markerPrefix)
    );
    if (legacy.length) {
      await OBR.scene.items.deleteItems(legacy.map(item => item.id));
    }
  } catch (error) {
    console.warn("Could not remove legacy shared Active Turn marker", error);
  }
}

async function drawMarker(tokenId: string, current: () => boolean) {
  // Use the clicked Token immediately on the initiating client. Other clients
  // resolve it from the shared scene after receiving the turn metadata.
  const [tokenItems, localMarkers] = await Promise.all([
    OBR.scene.items.getItems([tokenId]),
    OBR.scene.local.getItems([markerId(tokenId)]),
  ]);
  const token = tokenItems.find(item => item.id === tokenId);
  if (!current()) return false;
  if (!token) return false;
  const primary = localMarkers.find(item => item.id === markerId(tokenId)) as Image | undefined;

  const tokenImage = token as Partial<Image>;
  const dpi = tokenImage.grid?.dpi;
  const imageWidth = tokenImage.image?.width;
  const imageHeight = tokenImage.image?.height;
  const hasImageDimensions =
    typeof dpi === "number" && dpi > 0 &&
    typeof imageWidth === "number" && imageWidth > 0 &&
    typeof imageHeight === "number" && imageHeight > 0;

  const bounds = hasImageDimensions
    ? undefined
    : await OBR.scene.items.getItemBounds([tokenId]);
  if (!hasImageDimensions && !bounds) return false;

  const baseWidth = hasImageDimensions
    ? imageWidth! / dpi!
    : bounds!.width / Math.max(Math.abs(token.scale.x), 0.0001);
  const baseHeight = hasImageDimensions
    ? imageHeight! / dpi!
    : bounds!.height / Math.max(Math.abs(token.scale.y), 0.0001);
  const geometry = markerGeometry(baseWidth, baseHeight, token.scale);
  if (!geometry || !current()) return false;

  const marker: Image = {
    id: markerId(tokenId),
    name: "Active Turn Corner Brackets",
    type: "IMAGE",
    visible: true,
    locked: true,
    createdUserId: OBR.player.id,
    lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id,
    zIndex: token.zIndex + 10,
    disableAutoZIndex: true,
    position: token.position,
    rotation: 0,
    scale: geometry.scale,
    metadata: {[ACTIVE_TURN_MARKER_KEY]: true, tokenId},
    layer: "ATTACHMENT",
    attachedTo: tokenId,
    disableHit: true,
    image: {
      url: new URL("active-turn-corner.svg", window.location.href).toString(),
      width: 1000,
      height: 1000,
      mime: "image/svg+xml",
    },
    grid: {
      offset: {x: 500, y: 500},
      dpi: geometry.imageDpi,
    },
    text: {
      richText: [{type: "paragraph", children: [{text: ""}]}],
      plainText: "",
      style: {
        fillColor: "#FFFFFF",
        fillOpacity: 0,
        strokeColor: "#FFFFFF",
        strokeOpacity: 0,
        strokeWidth: 0,
        textAlign: "CENTER",
        textAlignVertical: "MIDDLE",
        fontFamily: "Roboto",
        fontSize: 1,
        fontWeight: 400,
        lineHeight: 1,
        padding: 0,
      },
      type: "PLAIN",
      width: "AUTO",
      height: "AUTO",
    },
    textItemType: "LABEL",
  };

  if (!current()) return false;
  // Local scene items render immediately for this player without waiting for
  // a room-wide item write. Every connected player creates their own copy.
  if (primary) {
    await OBR.scene.local.updateItems([primary], drafts => {
      Object.assign(drafts[0], marker);
    });
  } else {
    await OBR.scene.local.addItems([marker]);
  }

  void removeLegacySharedMarker(tokenId);
  return true;
}


// Serialize local writes. A superseded write is followed by reconciliation of
// the latest desired marker, including removal of any just-written stale one.
let revision = 0;
let work: Promise<void> = Promise.resolve();
let ownedId: string | null = null;

export function syncActiveTurnMarker(
  _previous: ActiveTurn | null,
  next: ActiveTurn | null,
  _token?: Item
): Promise<void> {
  const ticket = ++revision;
  const target = next?.tokenId ?? null;
  const run = async () => {
    if (ticket !== revision) return;
    if (ownedId && ownedId !== target) {
      await OBR.scene.local.deleteItems([markerId(ownedId)]).catch(() => undefined);
      ownedId = null;
    }
    if (!target || ticket !== revision) return;
    const applied = await drawMarker(target, () => ticket === revision);
    if (applied) ownedId = target;
  };
  work = work.catch(() => undefined).then(run).catch(error => {
    console.warn("Could not synchronize active turn marker", error);
  });
  return work;
}
