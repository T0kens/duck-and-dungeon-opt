import type { Item, Image, Shape, Text, Label, Path, PathCommand } from "@owlbear-rodeo/sdk";

// Owlbear SDK callback values can be revocable proxies. Copy them synchronously
// while the callback/API result is still valid, before caching or awaiting work.
export function toPlainData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sameStringArray(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const al = a?.length ?? 0;
  const bl = b?.length ?? 0;
  if (al !== bl) return false;
  for (let i = 0; i < al; i++) if (a![i] !== b![i]) return false;
  return true;
}

function sameCommands(a: readonly PathCommand[], b: readonly PathCommand[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (ca.length !== cb.length) return false;
    for (let j = 0; j < ca.length; j++) if (ca[j] !== cb[j]) return false;
  }
  return true;
}

export function needsUpdate(oldItem: Item, nextItem: Item): boolean {
  if (oldItem.type !== nextItem.type) return true;
  if (
    oldItem.zIndex !== nextItem.zIndex ||
    oldItem.disableHit !== nextItem.disableHit ||
    oldItem.locked !== nextItem.locked ||
    oldItem.rotation !== nextItem.rotation ||
    oldItem.scale?.x !== nextItem.scale?.x ||
    oldItem.scale?.y !== nextItem.scale?.y ||
    oldItem.position.x !== nextItem.position.x ||
    oldItem.position.y !== nextItem.position.y ||
    oldItem.attachedTo !== nextItem.attachedTo ||
    oldItem.layer !== nextItem.layer ||
    !sameStringArray(oldItem.disableAttachmentBehavior, nextItem.disableAttachmentBehavior)
  ) return true;

  if (oldItem.type === "PATH" && nextItem.type === "PATH") {
    const a = oldItem as Path;
    const b = nextItem as Path;
    return a.fillRule !== b.fillRule ||
      a.style.fillColor !== b.style.fillColor ||
      a.style.fillOpacity !== b.style.fillOpacity ||
      a.style.strokeColor !== b.style.strokeColor ||
      a.style.strokeOpacity !== b.style.strokeOpacity ||
      a.style.strokeWidth !== b.style.strokeWidth ||
      !sameCommands(a.commands, b.commands);
  }

  if (oldItem.type === "LABEL" && nextItem.type === "LABEL") {
    const a = oldItem as Label;
    const b = nextItem as Label;
    const as = a.text.style;
    const bs = b.text.style;
    return a.text.plainText !== b.text.plainText ||
      a.text.width !== b.text.width ||
      a.text.height !== b.text.height ||
      as.fontSize !== bs.fontSize ||
      as.fontWeight !== bs.fontWeight ||
      as.fontFamily !== bs.fontFamily ||
      as.fillColor !== bs.fillColor ||
      as.fillOpacity !== bs.fillOpacity ||
      as.strokeColor !== bs.strokeColor ||
      as.strokeOpacity !== bs.strokeOpacity ||
      as.strokeWidth !== bs.strokeWidth ||
      a.style.backgroundOpacity !== b.style.backgroundOpacity ||
      a.style.backgroundColor !== b.style.backgroundColor;
  }

  if (oldItem.type === "IMAGE" && nextItem.type === "IMAGE") {
    const a = oldItem as Image;
    const b = nextItem as Image;
    return a.image.url !== b.image.url || a.grid.dpi !== b.grid.dpi ||
      a.grid.offset.x !== b.grid.offset.x || a.grid.offset.y !== b.grid.offset.y;
  }

  if (oldItem.type === "SHAPE" && nextItem.type === "SHAPE") {
    const a = oldItem as Shape;
    const b = nextItem as Shape;
    return a.width !== b.width ||
      a.height !== b.height ||
      a.shapeType !== b.shapeType ||
      a.style.fillColor !== b.style.fillColor ||
      a.style.fillOpacity !== b.style.fillOpacity ||
      a.style.strokeColor !== b.style.strokeColor ||
      a.style.strokeOpacity !== b.style.strokeOpacity ||
      a.style.strokeWidth !== b.style.strokeWidth;
  }

  if (oldItem.type === "TEXT" && nextItem.type === "TEXT") {
    const a = oldItem as Text;
    const b = nextItem as Text;
    return a.text.plainText !== b.text.plainText ||
      a.text.width !== b.text.width ||
      a.text.height !== b.text.height ||
      a.text.style.fontSize !== b.text.style.fontSize ||
      a.text.style.fillColor !== b.text.style.fillColor;
  }

  return true;
}
