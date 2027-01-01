import OBR from "@owlbear-rodeo/sdk";
import { removeManyFromInitiative } from "./initiative-service";
import "./initiative-remove.css";

const modalId = "com.duck-and-dungeon-opt/initiative-remove";
let ids: string[] = [];
try {
  const parsed: unknown = JSON.parse(new URLSearchParams(location.search).get("ids") ?? "[]");
  if (Array.isArray(parsed)) ids = [...new Set(parsed.filter((x): x is string => typeof x === "string"))];
} catch { /* Invalid selection. */ }
const confirm = document.querySelector<HTMLButtonElement>("#confirm")!;
const description = document.querySelector<HTMLElement>("#description")!;
description.textContent = "Remove selected combatants from the tracker? Tokens stay on the map.";
confirm.disabled = true;
document.querySelector("#cancel")!.addEventListener("click", () => void OBR.modal.close(modalId));
confirm.addEventListener("click", async () => {
  if (!ids.length) return;
  confirm.disabled = true;
  try {
    await removeManyFromInitiative(ids);
    await OBR.modal.close(modalId);
  } catch (error) {
    description.textContent = error instanceof Error ? error.message : "Could not remove combatants.";
    confirm.disabled = false;
  }
});
OBR.onReady(() => { confirm.disabled = !ids.length; });
