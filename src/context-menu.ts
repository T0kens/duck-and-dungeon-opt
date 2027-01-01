import OBR from "@owlbear-rodeo/sdk";
import { CONTEXT_MENU_ID, ITEM_ACTIVE_KEY, CONDITION_MODAL_ID } from "./constants";
import { activateTurn, endTurn } from "./turn-state";
import { addManyToInitiative, confirmInitiativeRemoval, INITIATIVE_MEMBER_KEY } from "./initiative-service";

const assetUrl = (path: string) => new URL(path, window.location.href).toString();

// Owlbear can retain a context-menu page after its menu registration is
// refreshed. A versioned URL forces the updated production dropdown to load.
const combatStatsUrl = new URL(assetUrl("combat-stats.html"));
combatStatsUrl.searchParams.set("v", "0.1.0-stats3");

async function createContextMenu(
  menu: Parameters<typeof OBR.contextMenu.create>[0]
): Promise<void> {
  try {
    await OBR.contextMenu.create(menu);
    console.info("Context menu registered", menu.id);
  } catch (error) {
    // Keep a single failed menu from preventing the remaining tools from loading.
    console.error("Context menu registration failed", menu.id, error);
  }
}

export async function registerContextMenu(): Promise<void> {
  // Context-menu registrations can outlive a background reload. Remove every
  // current and retired menu ID before recreating the production menus, so old
  // prototype entries cannot remain visible after an extension update.
  const menuIds = [
    CONTEXT_MENU_ID,
    `${CONTEXT_MENU_ID}/manage-conditions`,
    `${CONTEXT_MENU_ID}/manage-combat-stats`,
    `${CONTEXT_MENU_ID}/initiative`,
    `${CONTEXT_MENU_ID}/add-initiative`,
    `${CONTEXT_MENU_ID}/remove-initiative`
  ];
  for (const id of menuIds) {
    try {
      await OBR.contextMenu.remove(id);
    } catch (error) {
      // A menu that does not exist yet is expected on first installation.
      console.debug("Context menu cleanup skipped", id, error);
    }
  }

  console.info("Registering Duck&Dungeon Optimize Test context menus");
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/add-initiative`,
    icons: [
      {
        icon: assetUrl("icons/your-turn.svg"),
        label: "Add to Initiative",
        filter: {
          min: 1, max: 1, permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", INITIATIVE_MEMBER_KEY], value: true, operator: "!=" }
          ]
        }
      },
      {
        icon: assetUrl("icons/your-turn.svg"),
        label: "Add to Initiative",
        filter: {
          min: 2, permissions: ["UPDATE"],
          some: [{ key: "layer", value: "CHARACTER" }]
        }
      }
    ],
    async onClick(context) {
      try { await addManyToInitiative(context.items); }
      catch (error) { console.warn(error); await OBR.notification.show("Could not add initiative", "ERROR"); }
    }
  });
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/remove-initiative`,
    icons: [{ icon: assetUrl("icons/end-turn.svg"), label: "Remove from Initiative", filter: {
      min: 1, roles: ["GM"], permissions: ["UPDATE"],
      some: [{ key: ["metadata", INITIATIVE_MEMBER_KEY], value: true }]
    } }],
    async onClick(context) {
      try { await confirmInitiativeRemoval(context.items.map(item => item.id)); }
      catch (error) { console.warn(error); }
    }
  });
  await createContextMenu({
    id: CONTEXT_MENU_ID,
    icons: [
      {
        icon: assetUrl("icons/your-turn.svg"),
        label: "Your Turn",
        filter: {
          min: 1, max: 1, permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", ITEM_ACTIVE_KEY], value: true, operator: "!=" }
          ]
        }
      },
      {
        icon: assetUrl("icons/end-turn.svg"),
        label: "End Turn",
        filter: {
          min: 1, max: 1, permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", ITEM_ACTIVE_KEY], value: true }
          ]
        }
      }
    ],
    async onClick(context) {
      if (context.items.length !== 1) return;
      const item = context.items[0];
      if (item.layer !== "CHARACTER") return;
      if (item.metadata?.[ITEM_ACTIVE_KEY] === true) await endTurn(item.id);
      else await activateTurn(item);
    }
  });

  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/manage-conditions`,
    icons: [{
      icon: assetUrl("icons/conditions.svg"),
      label: "Manage Conditions",
      filter: { min: 1, max: 1, every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      if (context.items.length !== 1) return;
      const item = context.items[0];
      if (item.layer !== "CHARACTER") return;
      await OBR.modal.open({
        id: CONDITION_MODAL_ID,
        url: `${assetUrl("conditions.html")}?itemId=${encodeURIComponent(item.id)}`,
        width: 580,
        height: 700
      });
    }
  });

  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/manage-combat-stats`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Manage Combat Stats",
      filter: { min: 1, max: 1 }
    }],
    embed: {
      // Render directly below the context-menu entry instead of opening a modal.
      // The embed uses the current token selection from the Owlbear SDK.
      url: combatStatsUrl.toString(),
      height: 390
    }
  });
}
